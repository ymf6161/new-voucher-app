/** Money in whole pence, so totals and differences add up exactly. Blank or unreadable text is 0. */
export function pence(value: number | string | null | undefined): number {
  const n = typeof value === "string" ? parseFloat(value) : value;
  return n == null || isNaN(n) ? 0 : Math.round(n * 100);
}

export const pounds = (value: number): string => (value / 100).toFixed(2);

export type LineMode = "adjustment" | "direct";

/** A line being typed in while banking. */
export interface DraftLine {
  key: string;
  missing: boolean;
  quantity: string;
  amount: string;
  type: string;
  voucherNumber: string;
  voucherCompanyId: string;
  receivedFromId: string;
  receivedFrom: string;
  referenceId: string;
  reference: string;
  /** The banked voucher line this was started from, if any. */
  sourceId?: string;
}

let lineNumber = 0;
export function newLine(fields: Partial<DraftLine> = {}): DraftLine {
  return {
    key: `line-${++lineNumber}`, missing: true, quantity: "1", amount: "", type: "PPV", voucherNumber: "", voucherCompanyId: "",
    receivedFromId: "", receivedFrom: "", referenceId: "", reference: "", ...fields,
  };
}

/** What a line adds to (or takes off) the deposit, in pence. */
export function linePence(line: DraftLine): number {
  return pence(line.amount) * (Number(line.quantity) || 0) * (line.missing ? -1 : 1);
}

/** What still needs filling in, or "" when the lines can be saved. */
export function lineProblem(lines: DraftLine[]): string {
  for (const line of lines) {
    if (!pence(line.amount)) return "Enter the amount of each line.";
    if (!Number(line.quantity)) return "Enter how many vouchers each line is for.";
    if (!line.voucherCompanyId) return "Choose the voucher company for each line.";
    if (line.receivedFrom && !line.receivedFromId) return `Pick "${line.receivedFrom}" from the list, or add it as a new name.`;
    if (line.reference && !line.referenceId) return `Pick "${line.reference}" from the list, or add it as a new reference.`;
  }
  return "";
}

/** The shape the database expects; a missing voucher has a minus quantity. */
export function linePayload(line: DraftLine) {
  return {
    voucherCompanyId: line.voucherCompanyId,
    type: line.type,
    voucherNumber: line.voucherNumber || null,
    amount: pounds(pence(line.amount)),
    quantity: Number(line.quantity) * (line.missing ? -1 : 1),
    receivedFromId: line.receivedFromId || null,
    referenceId: line.referenceId || null,
  };
}

/** An agent's usual fee on a total, in pence. */
export function usualFee(totalPence: number, percent: number | string | null | undefined): number {
  return Math.max(0, Math.round((totalPence * (Number(percent) || 0)) / 100));
}
