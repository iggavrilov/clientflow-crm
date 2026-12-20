import { supabaseClient } from "../../security/auth";
import { addAmounts, businessDate, calculateFinanceSummary, type Currency } from "./money";

export type Obligation = { id: string; service_item_id: string | null; expense_id: string | null; kind: "service_fee" | "expense_reimbursement"; description: string; amount: string; currency: Currency; payment_condition: string; status: "future" | "due" | "cancelled"; due_on: string | null; client_financial_obligation_adjustments?: { amount_delta: string }[] };
export type Expense = { id: string; service_item_id: string | null; category: string; description: string; amount: string; currency: Currency; expense_date: string; paid_at: string | null; institution_or_recipient: string | null; payer: "owner" | "client" | "third_party"; reimbursement_required: boolean; included_in_service_price: boolean; status: "planned" | "incurred" | "paid" | "cancelled"; internal_notes: string | null; receipt_reference: string | null };
export type Payment = { id: string; direction: "receipt" | "refund"; payment_type: string; amount: string; currency: Currency; payment_date: string; payment_method: string; transaction_reference: string | null; reverses_payment_id: string | null; client_financial_payment_allocations?: { amount: string; obligation_id: string }[] };
export type Allocation = { id: string; payment_id: string; obligation_id: string; amount: string };
export type Adjustment = { obligation_id: string; amount_delta: string; reason: string };
export type Conversion = { id: string; source_currency: Currency; target_currency: Currency; source_amount: string; exchange_rate: string; rate_direction: "target_per_source" | "source_per_target"; converted_amount: string; rate_date: string; rate_source: string };
export type FinancialEvent = { id: string; event_type: string; metadata: Record<string, string>; created_at: string };
export type ServiceOutcome = "pending" | "successful" | "partial" | "no_document_found" | "official_negative_response" | "cancelled_or_discontinued";
export type FinancialService = { id: string; item_reference: string; title: string; status: string; financial_outcome: ServiceOutcome; partial_agreed_amount: string | null; agreed_fee_amount: string | null; fee_currency: Currency | null; payment_condition: string | null; payment_condition_details: string | null; fee_due_on: string | null; planned_government_fee: string | null; planned_government_fee_currency: Currency | null; government_fee_included_in_price: boolean };
export type FinanceBundle = { obligations: Obligation[]; expenses: Expense[]; payments: Payment[]; allocations: Allocation[]; adjustments: Adjustment[]; conversions: Conversion[]; events: FinancialEvent[]; services: FinancialService[]; preferredCurrency: Currency };

function db() { if (!supabaseClient) throw new Error("Supabase is not configured."); return supabaseClient; }
function check(error: { message: string } | null) { if (error) { console.error("Financial request failed"); throw new Error("Не удалось выполнить финансовую операцию."); } }

export async function getFinanceBundle(clientId: string): Promise<FinanceBundle> {
  const client = await db().from("clients").select("preferred_settlement_currency").eq("id", clientId).single(); check(client.error);
  const [obligations, expenses, payments, allocations, adjustments, conversions, events, services] = await Promise.all([
    db().from("client_financial_obligations").select("id,service_item_id,expense_id,kind,description,amount::text,currency,payment_condition,status,due_on,client_financial_obligation_adjustments(amount_delta::text)").eq("client_id", clientId).order("created_at"),
    db().from("client_financial_expenses").select("id,service_item_id,category,description,amount::text,currency,expense_date,paid_at,institution_or_recipient,payer,reimbursement_required,included_in_service_price,status,internal_notes,receipt_reference").eq("client_id", clientId).order("expense_date", { ascending: false }),
    db().from("client_financial_payments").select("id,direction,payment_type,amount::text,currency,payment_date,payment_method,transaction_reference,reverses_payment_id,client_financial_payment_allocations(amount::text,obligation_id)").eq("client_id", clientId).order("payment_date", { ascending: false }),
    db().from("client_financial_payment_allocations").select("id,payment_id,obligation_id,amount::text").eq("client_id", clientId),
    db().from("client_financial_obligation_adjustments").select("obligation_id,amount_delta::text,reason").eq("client_id", clientId),
    db().from("client_currency_conversions").select("id,source_currency,target_currency,source_amount::text,exchange_rate::text,rate_direction,converted_amount::text,rate_date,rate_source").eq("client_id", clientId).order("rate_date", { ascending: false }),
    db().from("client_financial_history").select("id,event_type,metadata,created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(100),
    db().from("client_service_items").select("id,item_reference,title,status,financial_outcome,partial_agreed_amount::text,agreed_fee_amount::text,fee_currency,payment_condition,payment_condition_details,fee_due_on,planned_government_fee::text,planned_government_fee_currency,government_fee_included_in_price").eq("client_id", clientId).order("item_reference"),
  ]);
  [obligations, expenses, payments, allocations, adjustments, conversions, events, services].forEach(row => check(row.error));
  const today=businessDate();
  const normalizedObligations=((obligations.data ?? []) as Obligation[]).map(row=>row.status==="future"&&row.due_on!==null&&row.due_on<=today?{...row,status:"due" as const}:row);
  return { obligations: normalizedObligations, expenses: (expenses.data ?? []) as Expense[], payments: (payments.data ?? []) as Payment[], allocations: (allocations.data ?? []) as Allocation[], adjustments: (adjustments.data ?? []) as Adjustment[], conversions: (conversions.data ?? []) as Conversion[], events: (events.data ?? []) as FinancialEvent[], services: (services.data ?? []) as FinancialService[], preferredCurrency: (client.data?.preferred_settlement_currency ?? "MDL") as Currency };
}

export async function getFinanceDashboardSummary(month: string) {
  const dbClient=db();
  const today=new Date().toISOString().slice(0,10);
  const [year,monthNumber]=month.split("-").map(Number);
  const startOfMonth=`${month}-01`;
  const monthEndDay=new Date(year!,monthNumber!,0).getDate();
  const endOfMonth=`${month}-${String(monthEndDay).padStart(2,"0")}`;
  const [obligations,adjustments,allocations,payments,expenses]=await Promise.all([
    dbClient.from("client_financial_obligations").select("id,client_id,kind,amount::text,currency,status,due_on"),
    dbClient.from("client_financial_obligation_adjustments").select("obligation_id,amount_delta::text"),
    dbClient.from("client_financial_payment_allocations").select("payment_id,obligation_id,amount::text"),
    dbClient.from("client_financial_payments").select("id,amount::text,currency,direction,payment_date"),
    dbClient.from("client_financial_expenses").select("amount::text,currency,payer,status,category,expense_date"),
  ]);
  [obligations,adjustments,allocations,payments,expenses].forEach(result=>check(result.error));
  const obligationRows=((obligations.data??[]) as {id:string;client_id:string;kind:"service_fee"|"expense_reimbursement";amount:string;currency:Currency;status:"future"|"due"|"cancelled";due_on:string|null}[]).map(row=>row.status==="future"&&row.due_on!==null&&row.due_on<=today?{...row,status:"due" as const}:row);
  const adjustmentRows=(adjustments.data??[]) as {obligation_id:string;amount_delta:string}[];
  const paymentRows=(payments.data??[]) as {id:string;amount:string;currency:Currency;direction:"receipt"|"refund";payment_date:string}[];
  const expenseRows=(expenses.data??[]) as {amount:string;currency:Currency;payer:"owner"|"client"|"third_party";status:"planned"|"incurred"|"paid"|"cancelled";category:string;expense_date:string}[];
  const summaries=calculateFinanceSummary(
    obligationRows.map(row=>({currency:row.currency,amount:row.amount,status:row.status,kind:row.kind,adjustments:adjustmentRows.filter(a=>a.obligation_id===row.id).map(a=>a.amount_delta)})),
    expenseRows.map(row=>({currency:row.currency,amount:row.amount,status:row.status==="cancelled"?"planned":row.status,payer:row.payer,reimbursable:false,includedInPrice:false,category:row.category})),
    paymentRows,
    (allocations.data??[]).map(row=>({currency:paymentRows.find(p=>p.id===row.payment_id)?.currency??"MDL",amount:row.amount})),
  );
  const monthPayments=paymentRows.filter(row=>row.direction==="receipt"&&row.payment_date>=startOfMonth&&row.payment_date<=endOfMonth).reduce((groups,row)=>({ ...groups,[row.currency]:addAmounts(groups[row.currency]??"0.00",row.amount) }),{} as Record<string,string>);
  const monthExpenses=expenseRows.filter(row=>row.status!=="planned"&&row.status!=="cancelled"&&row.expense_date>=startOfMonth&&row.expense_date<=endOfMonth).reduce((groups,row)=>({ ...groups,[row.currency]:addAmounts(groups[row.currency]??"0.00",row.amount) }),{} as Record<string,string>);
  return { currencies:summaries.map(row=>({currency:row.currency,outstandingDue:row.outstandingDue,unallocatedCredit:row.unallocatedCredit,receivedThisMonth:monthPayments[row.currency]??"0.00",actualExpensesThisMonth:monthExpenses[row.currency]??"0.00"})),overdueClientCount:new Set(obligationRows.filter(row=>row.status==="due"&&row.due_on!==null&&row.due_on<today).map(row=>row.client_id)).size };
}

export async function setPreferredCurrency(clientId: string, currency: Currency) {
  const { error } = await db().from("clients").update({ preferred_settlement_currency: currency }).eq("id", clientId); check(error);
}
export async function setServiceFee(serviceId: string, amount: string, currency: Currency, condition: string, dueOn: string | null, details: string | null, reason: string | null) {
  const { error } = await db().rpc("set_service_financial_terms", { p_service_item_id: serviceId, p_amount: amount, p_currency: currency, p_condition: condition, p_due_on: dueOn, p_details: details, p_reason: reason }); check(error);
}
export async function setServiceOutcome(serviceId: string, outcome: ServiceOutcome, reason: string, partialAmount: string | null) {
  const { error } = await db().rpc("set_client_service_financial_outcome", { p_service_item_id: serviceId, p_outcome: outcome, p_reason: reason, p_partial_amount: partialAmount }); check(error);
}
export async function setPlannedGovernmentFee(serviceId: string, amount: string, currency: Currency, included: boolean) {
  const { error } = await db().rpc("set_service_planned_government_fee", { p_service_item_id: serviceId, p_amount: amount, p_currency: currency, p_included: included }); check(error);
}
export async function createExpense(clientId: string, value: { serviceId: string | null; category: string; description: string; amount: string; currency: Currency; expenseDate: string; paidAt: string | null; recipient: string | null; payer: string; reimbursable: boolean; included: boolean; status: string; notes: string | null; receiptReference: string | null }) {
  const { error } = await db().rpc("create_client_financial_expense", { p_client_id: clientId, p_service_item_id: value.serviceId, p_category: value.category, p_description: value.description, p_amount: value.amount, p_currency: value.currency, p_expense_date: value.expenseDate, p_paid_at: value.paidAt, p_institution_or_recipient: value.recipient, p_payer: value.payer, p_reimbursement_required: value.reimbursable, p_included_in_service_price: value.included, p_status: value.status, p_internal_notes: value.notes, p_receipt_reference: value.receiptReference }); check(error);
}
export async function updateExpenseStatus(expenseId: string, status: string, paidAt: string | null, reason: string) {
  const { error } = await db().rpc("update_client_financial_expense", { p_expense_id: expenseId, p_status: status, p_paid_at: paidAt, p_reason: reason }); check(error);
}
export async function editExpense(expenseId: string, value: { description: string; category: string; amount: string; currency: Currency; date: string; payer: string; reimbursable: boolean; included: boolean; recipient: string | null; receiptReference: string | null; notes: string | null; reason: string }) {
  const { error } = await db().rpc("edit_client_financial_expense", { p_expense_id: expenseId, p_description: value.description, p_category: value.category, p_amount: value.amount, p_currency: value.currency, p_expense_date: value.date, p_payer: value.payer, p_reimbursement_required: value.reimbursable, p_included: value.included, p_recipient: value.recipient, p_receipt_reference: value.receiptReference, p_internal_notes: value.notes, p_reason: value.reason }); check(error);
}
export async function recordPayment(clientId: string, value: { direction: "receipt" | "refund"; type: string; amount: string; currency: Currency; date: string; method: string; reference: string | null; notes: string | null; originalPaymentId: string | null }) {
  const { error } = await db().rpc("record_client_financial_payment", { p_client_id: clientId, p_direction: value.direction, p_payment_type: value.type, p_amount: value.amount, p_currency: value.currency, p_payment_date: value.date, p_payment_method: value.method, p_transaction_reference: value.reference, p_notes: value.notes, p_reverses_payment_id: value.originalPaymentId }); check(error);
}
export async function setAllocation(paymentId: string, obligationId: string, amount: string, reason: string) {
  const { error } = await db().rpc("set_client_payment_allocation", { p_payment_id: paymentId, p_obligation_id: obligationId, p_amount: amount, p_reason: reason }); check(error);
}
export async function adjustObligation(obligationId: string, delta: string, reason: string) {
  const { error } = await db().rpc("adjust_client_financial_obligation", { p_obligation_id: obligationId, p_amount_delta: delta, p_reason: reason }); check(error);
}
export async function setObligationStatus(obligationId: string, status: string, reason: string) {
  const { error } = await db().rpc("set_client_financial_obligation_status", { p_obligation_id: obligationId, p_status: status, p_reason: reason }); check(error);
}
export async function createConversion(clientId: string, value: { sourceCurrency: Currency; targetCurrency: Currency; sourceAmount: string; rate: string; direction: "target_per_source" | "source_per_target"; convertedAmount: string; rateDate: string; source: string }) {
  const { error } = await db().rpc("create_client_currency_conversion", { p_client_id: clientId, p_source_currency: value.sourceCurrency, p_target_currency: value.targetCurrency, p_source_amount: value.sourceAmount, p_exchange_rate: value.rate, p_direction: value.direction, p_converted_amount: value.convertedAmount, p_rate_date: value.rateDate, p_rate_source: value.source }); check(error);
}
