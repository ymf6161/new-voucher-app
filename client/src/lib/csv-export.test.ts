import { describe, expect, it } from "vitest";
import { csvCell } from "./csv-export";

describe("csvCell", () => {
  it("neutralises text a spreadsheet would run as a formula", () => {
    expect(csvCell('=HYPERLINK("http://evil.example","Click")')).toBe(`"'=HYPERLINK(""http://evil.example"",""Click"")"`);
    expect(csvCell("+44 7700 900000")).toBe(`"'+44 7700 900000"`);
    expect(csvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(csvCell("-2+3")).toBe(`"'-2+3"`);
    expect(csvCell("\tcmd")).toBe(`"'\tcmd"`);
  });

  it("keeps numbers and ordinary text as they are", () => {
    expect(csvCell("-12.50")).toBe('"-12.50"');
    expect(csvCell(-5)).toBe('"-5"');
    expect(csvCell("Mr Cohen")).toBe('"Mr Cohen"');
    expect(csvCell(null)).toBe('""');
  });
});
