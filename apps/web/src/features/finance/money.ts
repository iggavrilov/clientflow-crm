export const currencies = ["MDL", "EUR", "USD", "RUB", "RON"] as const;
export type Currency = typeof currencies[number];
export type Decimal = string;

const currencyPattern = /^[A-Z]{3}$/;

export function normalizeAmount(value: string): Decimal {
  const input = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(input)) throw new Error("Enter a non-negative amount with up to two decimal places.");
  const [whole, fractional = ""] = input.split(".");
  const cents = `${fractional}00`.slice(0, 2);
  const wholeValue = BigInt(whole);
  return `${wholeValue}.${cents}`;
}

export function normalizeSignedAmount(value: string): Decimal {
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  const negative = normalized.startsWith("-");
  const absolute = normalizeAmount(negative ? normalized.slice(1) : normalized);
  return negative && absolute !== "0.00" ? `-${absolute}` : absolute;
}

export function toMinorUnits(value: Decimal): bigint {
  if (!/^-?\d+\.\d{2}$/.test(value)) throw new Error("Invalid stored amount.");
  const negative = value.startsWith("-");
  const [whole, fractional] = (negative ? value.slice(1) : value).split(".");
  const amount = BigInt(whole) * 100n + BigInt(fractional);
  return negative ? -amount : amount;
}

export function fromMinorUnits(value: bigint): Decimal {
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

export function addAmounts(...values: Decimal[]): Decimal {
  return fromMinorUnits(values.reduce((sum, value) => sum + toMinorUnits(value), 0n));
}

export function subtractAmounts(left: Decimal, right: Decimal): Decimal {
  return fromMinorUnits(toMinorUnits(left) - toMinorUnits(right));
}

export function validateCurrency(value: string): Currency {
  if (!currencyPattern.test(value) || !currencies.includes(value as Currency)) throw new Error("Unsupported currency.");
  return value as Currency;
}

export function businessDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Chisinau", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function convertAmount(amount: Decimal, rate: string, direction: "target_per_source" | "source_per_target") {
  if (!/^\d+(?:\.\d{1,10})?$/.test(rate) || BigInt(rate.replace(".", "")) === 0n) throw new Error("Exchange rate must be positive.");
  const [whole, fractional = ""] = rate.split(".");
  const scale = 10n ** 10n;
  const rateScaled = BigInt(whole) * scale + BigInt(`${fractional}0000000000`.slice(0, 10));
  const source = toMinorUnits(amount);
  const numerator = direction === "target_per_source" ? source * rateScaled : source * scale;
  const denominator = direction === "target_per_source" ? scale : rateScaled;
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return fromMinorUnits(quotient + (remainder * 2n >= denominator ? 1n : 0n));
}

export function safeCsvCell(value: string): string {
  const safe = /^\s*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export interface ObligationRow { currency: Currency; amount: Decimal; status: "future" | "due" | "cancelled"; kind: "service_fee" | "expense_reimbursement"; adjustments?: Decimal[] }
export interface ExpenseRow { currency: Currency; amount: Decimal; status: "planned" | "incurred" | "paid"; payer: "owner" | "client" | "third_party"; reimbursable: boolean; includedInPrice: boolean; category: string }
export interface PaymentRow { currency: Currency; amount: Decimal; direction: "receipt" | "refund" }
export interface AllocationRow { currency: Currency; amount: Decimal }
export interface CurrencySummary {
  currency: Currency;
  agreedFees: Decimal;
  plannedGovernmentFees: Decimal;
  actualGovernmentFees: Decimal;
  otherActualExpenses: Decimal;
  dueServiceFees: Decimal;
  futureConditional: Decimal;
  actualExpenses: Decimal;
  ownerPaidExpenses: Decimal;
  clientPaidExpenses: Decimal;
  reimbursableDue: Decimal;
  receivedNet: Decimal;
  refunds: Decimal;
  allocated: Decimal;
  unallocatedCredit: Decimal;
  outstandingDue: Decimal;
  netCashResult: Decimal;
}

export function calculateFinanceSummary(obligations: ObligationRow[], expenses: ExpenseRow[], payments: PaymentRow[], allocations: AllocationRow[], plannedGovernmentFees: { currency: Currency; amount: Decimal }[] = []): CurrencySummary[] {
  const all = new Set<Currency>([...obligations.map(x => x.currency), ...expenses.map(x => x.currency), ...payments.map(x => x.currency), ...allocations.map(x => x.currency), ...plannedGovernmentFees.map(x => x.currency)]);
  return [...all].sort().map(currency => {
    const obs = obligations.filter(x => x.currency === currency && x.status !== "cancelled");
    const amount = (rows: ObligationRow[]) => rows.reduce((sum, row) => addAmounts(sum, row.amount, ...(row.adjustments ?? [])), "0.00");
    const exp = expenses.filter(x => x.currency === currency && x.status !== "planned");
    const pay = payments.filter(x => x.currency === currency);
    const refunds = pay.filter(row => row.direction === "refund").reduce((sum,row)=>addAmounts(sum,row.amount),"0.00");
    const receivedNet = pay.reduce((sum, row) => row.direction === "receipt" ? addAmounts(sum, row.amount) : subtractAmounts(sum, row.amount), "0.00");
    const allocated = allocations.filter(x => x.currency === currency).reduce((sum, row) => addAmounts(sum, row.amount), "0.00");
    const dueServiceFees = amount(obs.filter(x => x.kind === "service_fee" && x.status === "due"));
    const dueReimbursement = amount(obs.filter(x => x.kind === "expense_reimbursement" && x.status === "due"));
    const outstandingDue = subtractAmounts(addAmounts(dueServiceFees, dueReimbursement), allocated);
    const actualExpenses = exp.reduce((sum, row) => addAmounts(sum, row.amount), "0.00");
    const actualGovernmentFees = exp.filter(x=>x.category==="government_fee").reduce((sum,row)=>addAmounts(sum,row.amount),"0.00");
    const otherActualExpenses = exp.filter(x=>x.category!=="government_fee").reduce((sum,row)=>addAmounts(sum,row.amount),"0.00");
    const ownerPaidExpenses = exp.filter(x => x.payer === "owner" && x.status === "paid").reduce((sum, row) => addAmounts(sum, row.amount), "0.00");
    const clientPaidExpenses = exp.filter(x => x.payer === "client").reduce((sum, row) => addAmounts(sum, row.amount), "0.00");
    return { currency, agreedFees: amount(obs.filter(x => x.kind === "service_fee")), plannedGovernmentFees: plannedGovernmentFees.filter(x=>x.currency===currency).reduce((sum,row)=>addAmounts(sum,row.amount),"0.00"), actualGovernmentFees, otherActualExpenses, dueServiceFees, futureConditional: amount(obs.filter(x => x.status === "future")), actualExpenses, ownerPaidExpenses, clientPaidExpenses, reimbursableDue: dueReimbursement, receivedNet, refunds, allocated, unallocatedCredit: subtractAmounts(receivedNet, allocated), outstandingDue, netCashResult: subtractAmounts(receivedNet, ownerPaidExpenses) };
  });
}
