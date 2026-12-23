import { describe, expect, it } from "vitest";
import { buildExportSheets } from "./data-export";

const data = {
  voucher_companies: [{ id: "c1", name: "Company A" }],
  names: [{ id: "n1", name: "Mr A" }],
  references: [],
  banks: [{ id: "k1", name: "Main", account_number: "00123456", sort_code: "01-02-03" }],
  batches: [{ id: "b1", reference: "B-101", voucher_company_id: "c1", amount_sent: "33.30" }],
  deposits: [],
  vouchers: [{ id: "v1", date_received: "2026-12-01T00:00:00+00:00", voucher_company_id: "c1", received_from_id: "n1", batch_id: "b1", amount: "11.10", quantity: 3, status: "posted", future_column: "kept" }],
  company_settings: [{ business_name: "Test", logo_url: `data:image/png;base64,${"A".repeat(40000)}` }],
  members: [{ email: "a@example.com", role: "owner" }],
};
const read = (name: string, row = 1) => {
  const sheet = buildExportSheets(data).find((s) => s.sheet === name)!;
  return Object.fromEntries(sheet.data[0]!.map((h: any, i) => [h.value, (sheet.data[row]![i] as any)?.value]));
};

describe("full data export", () => {
  it("has one sheet per table, even when a table is empty", () => {
    expect(buildExportSheets(data).map((s) => s.sheet)).toEqual([
      "Vouchers", "Batches", "Deposits", "Companies", "Names", "References", "Banks", "Business settings", "Team",
    ]);
  });
  it("shows names for links, numbers as numbers, and leaves no stored column out", () => {
    expect(read("Vouchers")).toMatchObject({
      "Voucher company": "Company A", "Received from": "Mr A", Batch: "B-101", Amount: 11.1, Quantity: 3, Total: 33.3,
      ID: "v1", "Voucher company ID": "c1", "Future column": "kept",
    });
  });
  it("keeps leading zeros and stays within Excel's cell limit", () => {
    expect(read("Banks")).toMatchObject({ "Account number": "00123456", "Sort code": "01-02-03" });
    expect(read("Business settings")["Logo url"]).toBe("(image)");
  });
});
