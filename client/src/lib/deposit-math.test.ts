import { describe, expect, it } from "vitest";
import { linePayload, linePence, lineProblem, newLine, pence, usualFee } from "./deposit-math";

describe("banking maths", () => {
  it("works in whole pence", () => {
    expect(pence("0.29") + pence(0.1) + pence("")).toBe(39);
  });

  it("takes missing vouchers off and adds extra ones", () => {
    expect(linePence(newLine({ amount: "10" }))).toBe(-1000);
    expect(linePence(newLine({ amount: "2.50", quantity: "3", missing: false }))).toBe(750);
    expect(linePayload(newLine({ amount: "10", voucherCompanyId: "c" })).quantity).toBe(-1);
  });

  it("works out the usual fee after a missing voucher", () => {
    // 11 x £10 sent, one missing, 5% fee: £95 reaches the bank.
    const total = 11000 + linePence(newLine({ amount: "10" }));
    expect(total - usualFee(total, 5)).toBe(9500);
    expect(usualFee(1999, "2.5")).toBe(50);
  });

  it("asks for a typed name to be picked or added", () => {
    const line = newLine({ amount: "5", voucherCompanyId: "c" });
    expect(lineProblem([line])).toBe("");
    expect(lineProblem([{ ...line, receivedFrom: "New Person" }])).toContain("New Person");
    expect(lineProblem([{ ...line, amount: "" }])).toContain("amount");
  });
});
