import { describe, expect, it } from "vitest";
import { addAmounts, businessDate, calculateFinanceSummary, convertAmount, normalizeAmount, normalizeSignedAmount, safeCsvCell, subtractAmounts, toMinorUnits } from "./money";

describe("exact financial arithmetic", () => {
  it("normalizes and sums decimal amounts without floating point", () => {
    expect(normalizeAmount("0,10")).toBe("0.10");
    expect(addAmounts("0.10", "0.20", "19.99")).toBe("20.29");
    expect(subtractAmounts("10.00", "10.01")).toBe("-0.01");
    expect(normalizeSignedAmount("-12,50")).toBe("-12.50");
    expect(addAmounts("12.50", "-2.50")).toBe("10.00");
    expect(toMinorUnits("999999999999.99")).toBe(99999999999999n);
  });
  it("rejects excess precision and invalid values", () => {
    expect(() => normalizeAmount("2.003")).toThrow();
    expect(() => normalizeAmount("-1.00")).toThrow();
  });
  it("converts by explicit direction and rounds half up to minor units", () => {
    expect(convertAmount("10.00", "1.2500000000", "target_per_source")).toBe("12.50");
    expect(convertAmount("12.50", "1.2500000000", "source_per_target")).toBe("10.00");
    expect(convertAmount("1.00", "1.0050000000", "target_per_source")).toBe("1.01");
  });
  it("protects CSV formula cells", () => {
    expect(safeCsvCell("=HYPERLINK(1)")).toBe("\"'=HYPERLINK(1)\"");
    expect(safeCsvCell("Client \"A\"")).toBe("\"Client \"\"A\"\"\"");
  });
  it("uses the business timezone for ledger dates", () => {
    expect(businessDate(new Date("2026-12-19T22:30:00.000Z"))).toBe("2026-12-20");
  });
  it("keeps all totals separated by currency and excludes planned/client-paid outflows", () => {
    const [eur, mdl] = calculateFinanceSummary(
      [{ currency: "EUR", amount: "100.00", status: "future", kind: "service_fee" }, { currency: "MDL", amount: "200.00", status: "due", kind: "expense_reimbursement" }],
      [{ currency: "MDL", amount: "200.00", status: "paid", payer: "owner", reimbursable: true, includedInPrice: false, category:"government_fee" }, { currency: "EUR", amount: "20.00", status: "planned", payer: "owner", reimbursable: false, includedInPrice: false, category:"other" }, { currency: "MDL", amount: "50.00", status: "paid", payer: "client", reimbursable: false, includedInPrice: false, category:"other" }, { currency: "MDL", amount: "10.00", status: "incurred", payer: "owner", reimbursable: false, includedInPrice: false, category:"other" }],
      [{ currency: "EUR", amount: "30.00", direction: "receipt" }],
      [{ currency: "MDL", amount: "50.00" }],
    );
    expect(eur).toMatchObject({ agreedFees: "100.00", futureConditional: "100.00", actualExpenses: "0.00", receivedNet: "30.00", unallocatedCredit: "30.00" });
    expect(mdl).toMatchObject({ actualExpenses: "260.00", ownerPaidExpenses: "200.00", clientPaidExpenses: "50.00", outstandingDue: "150.00", netCashResult: "-200.00" });
  });
});
