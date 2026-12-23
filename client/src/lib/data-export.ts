import type { CellObject, Row } from "write-excel-file/browser";
import { entryLabel } from "./voucher-rules";

type DbRow = Record<string, any>;
export type ExportData = Record<string, any>;
export interface ExportSheet {
  sheet: string;
  data: Row[];
  columns: { width: number }[];
  stickyRowsCount: number;
}

interface ColumnDef {
  header: string;
  value: (row: DbRow) => unknown;
  kind?: "money" | "number" | "date";
  /** Database columns this one shows, so they aren't repeated at the end. */
  covers?: string[];
}

/** Excel refuses cells longer than this. */
const MAX_CELL = 32000;

const field = (key: string, header: string, kind?: ColumnDef["kind"]): ColumnDef => ({ header, kind, value: (r) => r[key], covers: [key] });
const headerFor = (key: string) => {
  const words = key.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase().split("_").map((w) => (w === "id" ? "ID" : w)).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function toCell(value: unknown, kind?: ColumnDef["kind"]): CellObject | null {
  if (value === null || value === undefined || value === "") return null;
  if (kind === "money" || kind === "number") {
    const n = Number(value);
    if (!isNaN(n)) return { value: n, type: Number, format: kind === "money" ? "£#,##0.00" : "0" };
  }
  if (kind === "date") {
    const day = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
    if (!isNaN(day.getTime())) return { value: day, type: Date, format: "dd/mm/yyyy" };
  }
  if (typeof value === "boolean") return { value: value ? "Yes" : "No", type: String };
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (text.startsWith("data:image/")) return { value: "(image)", type: String };
  return { value: text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text, type: String };
}

/**
 * Everything the account holds, one sheet per table. Links between tables are
 * shown as names first; every other stored column, ids included, follows, so
 * the file is complete.
 */
export function buildExportSheets(data: ExportData): ExportSheet[] {
  const rows = (table: string): DbRow[] => data[table] || [];
  const lookup = (table: string, label: string) => new Map(rows(table).map((r) => [r.id, r[label]]));
  const companies = lookup("voucher_companies", "name");
  const names = lookup("names", "name");
  const references = lookup("references", "reference");
  const banks = lookup("banks", "name");
  const batches = lookup("batches", "reference");
  const deposits = lookup("deposits", "reference");
  const link = (key: string, header: string, from: Map<any, any>): ColumnDef => ({ header, value: (r) => from.get(r[key]) });

  const sheets: [string, string, ColumnDef[]][] = [
    ["Vouchers", "vouchers", [
      field("date_received", "Date received", "date"),
      link("voucher_company_id", "Voucher company", companies),
      link("received_from_id", "Received from", names),
      link("reference_id", "Reference", references),
      field("type", "Type"),
      field("voucher_number", "Voucher number"),
      field("account_number", "Account number"),
      field("amount", "Amount", "money"),
      field("quantity", "Quantity", "number"),
      { header: "Total", kind: "money", value: (r) => Math.round(Number(r.amount) * 100) * Number(r.quantity) / 100 },
      field("status", "Status"),
      { header: "Recorded as", value: (r) => entryLabel({ entryType: r.entry_type, quantity: Number(r.quantity) }) || "Received", covers: ["entry_type"] },
      link("batch_id", "Batch", batches),
      link("deposit_id", "Deposit", deposits),
      field("notes", "Notes"),
    ]],
    ["Batches", "batches", [
      field("reference", "Batch number"),
      field("batch_date", "Batch date", "date"),
      link("voucher_company_id", "Voucher company", companies),
      link("agent_id", "Voucher processor", companies),
      link("bank_id", "Bank", banks),
      field("amount_sent", "Amount sent", "money"),
      field("status", "Status"),
      field("notes", "Notes"),
    ]],
    ["Deposits", "deposits", [
      field("reference", "Reference"),
      field("date_deposited", "Date banked", "date"),
      link("bank_id", "Bank", banks),
      link("voucher_company_id", "Voucher company", companies),
      link("agent_id", "Voucher processor", companies),
      field("amount_banked", "Amount banked", "money"),
      field("fee_amount", "Fee", "money"),
      link("fee_received_from_id", "Fee counted against (name)", names),
      link("fee_reference_id", "Fee counted against (reference)", references),
      field("adjustment_amount", "Difference", "money"),
      field("adjustment_reason", "Reason for difference"),
      field("notes", "Notes"),
    ]],
    ["Companies", "voucher_companies", [field("name", "Name"), { header: "Kind", value: (r) => (r.kind === "agent" ? "Voucher processor" : "Voucher company"), covers: ["kind"] }, field("fee_percent", "Usual fee %"), field("address", "Address"), field("city", "City"), field("postcode", "Postcode"), field("phone", "Phone"), field("email", "Email")]],
    ["Names", "names", [field("name", "Name"), field("address", "Address"), field("phone", "Phone"), field("email", "Email")]],
    ["References", "references", [field("reference", "Reference"), field("contact", "Contact"), field("notes", "Notes")]],
    ["Banks", "banks", [field("name", "Name"), field("account_number", "Account number"), field("sort_code", "Sort code")]],
    ["Business settings", "company_settings", [field("business_name", "Business name"), field("charity_number", "Charity number")]],
    ["Team", "members", [field("email", "Email"), field("firstName", "First name"), field("lastName", "Last name"), field("role", "Role")]],
  ];

  return sheets.map(([sheet, table, columns]) => {
    const covered = new Set(columns.flatMap((c) => c.covers || []));
    const rest = Array.from(new Set(rows(table).flatMap((r) => Object.keys(r)))).filter((key) => !covered.has(key));
    const all = [...columns, ...rest.map((key) => field(key, headerFor(key)))];
    return {
      sheet,
      columns: all.map((c) => ({ width: Math.max(14, c.header.length + 2) })),
      stickyRowsCount: 1,
      data: [
        all.map((c) => ({ value: c.header, type: String, fontWeight: "bold", backgroundColor: "#E5ECF8" }) as CellObject),
        ...rows(table).map((r) => all.map((c) => toCell(c.value(r), c.kind))),
      ],
    };
  });
}
