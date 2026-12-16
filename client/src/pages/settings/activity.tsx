import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column, type FilterDef } from "@/components/data-table";
import { formatDate } from "@/lib/format";

interface AuditEntry {
  id: string;
  tableName: string;
  recordId: string;
  action: "insert" | "update" | "delete";
  actorName: string;
  changedAt: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}

const THING: Record<string, string> = {
  vouchers: "Voucher",
  batches: "Batch",
  deposits: "Deposit",
  voucher_companies: "Voucher company",
  names: "Name",
  references: "Reference",
  banks: "Bank",
  company_settings: "Business details",
  account_users: "Team member",
};
const VERB = { insert: "added", update: "changed", delete: "removed" };
// Bookkeeping columns that change with every save and say nothing to a person.
const HIDDEN = new Set(["id", "account_id", "updated_at", "created_at"]);

const label = (key: string) => key.replace(/_id$/, "").replace(/_/g, " ");
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "empty" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** One line per changed field: "amount: 10 → 18". */
function describe(e: AuditEntry): string {
  const row = e.newValues || e.oldValues || {};
  const name = (row.voucher_number || row.reference || row.name || row.business_name || "") as string;
  if (e.action !== "update") return name ? `#${name}`.replace("##", "#") : "";
  return Object.keys(e.newValues || {})
    .filter((k) => !HIDDEN.has(k))
    .map((k) => `${label(k)}: ${show(e.oldValues?.[k])} → ${show(e.newValues?.[k])}`)
    .join(" · ");
}

export default function Activity() {
  const { data = [], isLoading } = useQuery<AuditEntry[]>({ queryKey: ["/api/activity"], staleTime: 0 });

  const columns: Column<AuditEntry>[] = [
    { key: "changedAt", header: "When", value: (e) => e.changedAt, render: (e) => <span className="num">{formatDate(e.changedAt)} {new Date(e.changedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span> },
    { key: "actorName", header: "Who" },
    { key: "what", header: "What", value: (e) => `${THING[e.tableName] || e.tableName} ${VERB[e.action]}`, render: (e) => <span><span className="font-medium">{THING[e.tableName] || e.tableName}</span> {VERB[e.action]}</span> },
    { key: "detail", header: "Detail", sortable: false, value: (e) => describe(e), render: (e) => <span className="block max-w-[520px] truncate text-muted-foreground" title={describe(e)}>{describe(e) || "—"}</span> },
  ];
  const filters: FilterDef<AuditEntry>[] = [
    { key: "who", label: "Who", type: "select", value: (e) => e.actorName },
    { key: "what", label: "Record", type: "select", value: (e) => THING[e.tableName] || e.tableName },
    { key: "action", label: "Action", type: "select", value: (e) => VERB[e.action] },
    { key: "when", label: "Date", type: "dateRange", value: (e) => e.changedAt },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Activity" description="Every change to your records: who made it and when. Nobody can edit or delete this log." />
      <Card>
        <CardContent className="pt-5">
          <DataTable
            data={data}
            columns={columns}
            isLoading={isLoading}
            filters={filters}
            searchPlaceholder="Search names, numbers, changes…"
            emptyMessage="No activity yet"
            summary={(rows) => <span>Latest {rows.length} of up to 500 changes</span>}
          />
        </CardContent>
      </Card>
    </div>
  );
}
