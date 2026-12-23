import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Building2, Landmark, Minus, Plus, Receipt } from "lucide-react";
import { AutoCompleteDropdown } from "@/components/auto-complete-dropdown";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BankSelect } from "@/components/bank-select";
import { DepositLinesEditor, PersonReferenceFields } from "@/components/deposit-lines";
import { MoneyInput } from "@/components/money-input";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column, type FilterDef } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { NOBODY, personProblem, linePayload, linePence, lineProblem, newLine, pence, pounds, usualFee, type DraftLine } from "@/lib/deposit-math";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, generateDepositReference } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import type { Bank, BatchWithRelations, VoucherCompany, VoucherWithRelations } from "@shared/schema";

interface CompanyWithPosted {
  company: VoucherCompany;
  voucherCount: number;
  totalQuantity?: number;
  totalAmount: number;
}

/** Who the money came from: a voucher company, or a voucher processor the vouchers were handed to. */
interface DepositSource {
  kind: "company" | "agent";
  id: string;
  name: string;
  feePercent?: number | string | null;
}

/** Bank vouchers that were posted, or money a voucher company paid in without any voucher. */
type BankingKind = "posted" | "direct";

/** Direct payments come out of the donor's account, so they are recorded as ACC. */
const newDirectLine = () => newLine({ missing: false, type: "ACC" });

const today = () => new Date().toISOString().slice(0, 10);

export function RecordDepositDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [banking, setBanking] = useState<BankingKind>("posted");
  const [source, setSource] = useState<DepositSource | null>(null);
  const [directCompany, setDirectCompany] = useState({ id: "", label: "" });
  /** Extra or missing vouchers, or the direct banking lines. */
  const [lines, setLines] = useState<DraftLine[]>([]);
  /** The fee typed in, or null while it follows the processor's usual percentage. */
  const [typedFee, setTypedFee] = useState<string | null>(null);
  const [feeFor, setFeeFor] = useState(NOBODY);
  const [bankId, setBankId] = useState("");
  const [dateBanked, setDateBanked] = useState(today());
  const [reference, setReference] = useState(generateDepositReference());
  const [notes, setNotes] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  /** How many of a multi-voucher line to bank; lines not listed are banked in full. */
  const [bankQty, setBankQty] = useState<Record<string, number>>({});
  /** The amount typed in, or null while it simply follows the vouchers chosen. */
  const [typedAmount, setTypedAmount] = useState<string | null>(null);
  const [adjustmentReason, setAdjustmentReason] = useState("");

  const chooseSource = (next: DepositSource | null) => {
    setSource(next);
    setSelectedIds([]);
    setBankQty({});
    setLines([]);
    setTypedFee(null);
    setFeeFor(NOBODY);
    setTypedAmount(null);
    setAdjustmentReason("");
  };
  const chooseBanking = (next: BankingKind) => {
    chooseSource(null);
    setBanking(next);
    if (next === "direct") setLines([newDirectLine()]);
  };
  const reset = () => {
    chooseSource(null);
    setBanking("posted");
    setDirectCompany({ id: "", label: "" });
    setBankId("");
    setDateBanked(today());
    setReference(generateDepositReference());
    setNotes("");
  };
  const close = () => {
    reset();
    onClose();
  };

  const { data: companiesWithPosted = [] } = useQuery<CompanyWithPosted[]>({
    queryKey: ["/api/vouchers/posted-by-company"],
    enabled: open,
    staleTime: 0,
  });
  const { data: agentsWithPosted = [] } = useQuery<CompanyWithPosted[]>({
    queryKey: ["/api/vouchers/posted-by-agent"],
    enabled: open,
    staleTime: 0,
  });
  const { data: companies = [] } = useQuery<VoucherCompany[]>({ queryKey: ["/api/voucher-companies"], enabled: open });
  const { data: banks = [] } = useQuery<Bank[]>({ queryKey: ["/api/banks"], enabled: open });
  const { data: batches = [] } = useQuery<BatchWithRelations[]>({ queryKey: ["/api/batches"], enabled: open });
  const { data: vouchers = [], isLoading: vouchersLoading } = useQuery<VoucherWithRelations[]>({
    queryKey: ["/api/vouchers", "posted", source?.kind, source?.id],
    queryFn: async () => {
      const filter = source?.kind === "agent" ? `agentId=${source.id}` : `companyId=${source?.id}`;
      return (await apiRequest("GET", `/api/vouchers?${filter}&status=posted`)).json();
    },
    enabled: open && !!source,
    staleTime: 0,
  });

  const batchRef = useMemo(() => Object.fromEntries(batches.map((b) => [b.id, b.reference])), [batches]);
  const qtyFor = (v: VoucherWithRelations) => (selectedIds.includes(v.id) ? bankQty[v.id] ?? v.quantity : 0);

  const selected = vouchers.filter((v) => selectedIds.includes(v.id));
  const selectedQty = selected.reduce((sum, v) => sum + qtyFor(v), 0);
  const selectedPence = selected.reduce((sum, v) => sum + pence(v.amount) * qtyFor(v), 0);
  // Worked out here rather than in an effect, so the total and the difference
  // always change together and the adjustment box never flickers.
  const isDirect = banking === "direct";
  const linesPence = lines.reduce((sum, line) => sum + linePence(line), 0);
  const totalPence = selectedPence + linesPence;
  const feeAmount = typedFee ?? (source?.feePercent && totalPence > 0 ? pounds(usualFee(totalPence, source.feePercent)) : "");
  const feePence = pence(feeAmount);
  const expectedPence = totalPence - feePence;
  const bankedAmount = typedAmount ?? (totalPence > 0 && expectedPence >= 0 ? pounds(expectedPence) : "");
  const bankedPence = bankedAmount === "" || isNaN(parseFloat(bankedAmount)) ? null : pence(bankedAmount);
  const differencePence = bankedPence === null ? 0 : bankedPence - expectedPence;
  const directLines = lines.map((line) => ({ ...line, voucherCompanyId: directCompany.id }));
  const problem = isDirect && !directCompany.id ? "Choose the voucher company that paid." : lineProblem(isDirect ? directLines : lines) || (feePence > 0 ? personProblem(feeFor) : "");

  useEffect(() => {
    if (open && !bankId) {
      const active = banks.filter((b) => !b.isArchived);
      if (active.length === 1) setBankId(active[0].id);
    }
  }, [open, bankId, banks]);

  /** Marks one more of a voucher line as missing or extra, keeping who it was for. */
  const adjustFrom = (v: VoucherWithRelations, missing: boolean) =>
    setLines((all) => {
      const same = all.find((line) => line.sourceId === v.id && line.missing === missing);
      if (same) return all.map((line) => (line === same ? { ...line, quantity: String((Number(line.quantity) || 0) + 1) } : line));
      return [
        ...all,
        newLine({
          sourceId: v.id, missing, amount: pounds(pence(v.amount)), type: v.type, voucherNumber: v.voucherNumber || "", voucherCompanyId: v.voucherCompanyId,
          receivedFromId: v.receivedFromId || "", receivedFrom: v.receivedFrom?.name || "",
          referenceId: v.referenceId || "", reference: v.reference?.reference || "",
        }),
      ];
    });

  const createCompany = async (name: string) => {
    try {
      const company = (await (await apiRequest("POST", "/api/voucher-companies", { name })).json()) as VoucherCompany;
      queryClient.invalidateQueries({ queryKey: ["/api/voucher-companies"] });
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      setDirectCompany({ id: company.id, label: company.name });
    } catch (error: any) {
      toast({ title: "Could not add company", description: error?.message?.replace(/^\d+: /, ""), variant: "destructive" });
    }
  };

  const setLineQty = (v: VoucherWithRelations, raw: string) => {
    const n = Math.max(1, Math.min(v.quantity, Math.floor(Number(raw) || 1)));
    setBankQty((prev) => ({ ...prev, [v.id]: n }));
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (!source && !isDirect) return;
      const companyIds = Array.from(new Set(selected.map((v) => v.voucherCompanyId)));
      const quantities = Object.fromEntries(
        selected.filter((v) => qtyFor(v) < v.quantity).map((v) => [v.id, qtyFor(v)]),
      );
      return apiRequest("POST", "/api/deposits", {
        bankId,
        voucherCompanyId: isDirect ? directCompany.id : source?.kind === "company" ? source.id : companyIds.length === 1 ? companyIds[0] : null,
        agentId: source?.kind === "agent" ? source.id : null,
        dateDeposited: dateBanked,
        amountBanked: pounds(bankedPence!),
        feeAmount: pounds(feePence),
        feeReceivedFromId: feePence > 0 ? feeFor.receivedFromId || null : null,
        feeReferenceId: feePence > 0 ? feeFor.referenceId || null : null,
        // The database works out the difference itself; it only needs the reason.
        adjustmentReason: differencePence ? adjustmentReason.trim() : null,
        reference: reference || null,
        notes: notes || null,
        voucherIds: selectedIds,
        quantities,
        adjustmentLines: isDirect ? [] : lines.map(linePayload),
        directLines: isDirect ? directLines.map(linePayload) : [],
      });
    },
    onSuccess: () => {
      for (const key of ["/api/deposits", "/api/vouchers", "/api/vouchers/posted-by-company", "/api/vouchers/posted-by-agent", "/api/batches", "/api/dashboard/stats"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast({ title: "Deposit recorded", description: isDirect ? `${formatCurrency(bankedPence! / 100)} direct banking recorded.` : `${selectedQty} voucher(s) banked.` });
      close();
    },
    onError: (error: any) => {
      toast({ title: "Could not record deposit", description: error?.message?.replace(/^\d+: /, ""), variant: "destructive" });
    },
  });

  const canSave =
    (isDirect ? lines.length > 0 : selectedIds.length > 0) &&
    !problem &&
    !!bankId &&
    !!dateBanked &&
    bankedPence !== null &&
    bankedPence >= 0 &&
    (differencePence === 0 || adjustmentReason.trim().length > 0) &&
    !mutation.isPending;

  // ---------- shared by both kinds of banking ----------
  const details = (
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="date-banked">Date banked *</Label>
          <Input id="date-banked" type="date" value={dateBanked} max={today()} onChange={(e) => setDateBanked(e.target.value)} data-testid="input-date-banked" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="deposit-bank">Bank account *</Label>
          <BankSelect id="deposit-bank" value={bankId} onValueChange={setBankId} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="deposit-reference">Reference</Label>
          <Input id="deposit-reference" value={reference} onChange={(e) => setReference(e.target.value)} data-testid="input-deposit-reference" />
        </div>
      </div>
  );

  const totals = (
    <>
      <div className="grid gap-4 rounded-md border bg-muted/30 p-4 sm:grid-cols-4">
        <div>
          <Label className="text-xs text-muted-foreground">{isDirect ? "Total" : "Vouchers"}</Label>
          <p className="text-lg font-semibold" data-testid="text-selected-total">
            {formatCurrency(totalPence / 100)}
          </p>
          {!isDirect && (
            <p className="text-xs text-muted-foreground">
              {selectedQty} voucher(s) ticked
              {linesPence !== 0 && `, ${linesPence > 0 ? "+" : "−"}${formatCurrency(Math.abs(linesPence) / 100)} miscounted`}
            </p>
          )}
        </div>
        <div className="space-y-1">
          <Label htmlFor="deposit-fee">Fee taken off</Label>
          <MoneyInput id="deposit-fee" value={feeAmount} onValueChange={setTypedFee} placeholder="0.00" data-testid="input-fee" />
          {typedFee === null && !!Number(source?.feePercent) && <p className="text-xs text-muted-foreground">Usual {Number(source!.feePercent)}%</p>}
        </div>
        <div className="space-y-1">
          <Label htmlFor="banked-amount">Amount banked *</Label>
          <MoneyInput
            id="banked-amount"
            value={bankedAmount}
            onValueChange={setTypedAmount}
            data-testid="input-banked-amount"
          />
          {typedAmount !== null && differencePence !== 0 && (
            <button type="button" className="text-xs text-primary underline" onClick={() => setTypedAmount(null)}>
              Use {formatCurrency(expectedPence / 100)}
            </button>
          )}
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Difference</Label>
          <p className={`text-lg font-semibold ${differencePence ? "text-amber-600" : "text-emerald-600"}`} data-testid="text-difference">
            {differencePence > 0 ? "+" : ""}
            {formatCurrency(differencePence / 100)}
          </p>
          <p className="text-xs text-muted-foreground">{differencePence ? "Not explained yet" : "All accounted for"}</p>
        </div>
      </div>

      {feePence > 0 && (
        <div className="rounded-md border bg-muted/30 p-4" data-testid="fee-link">
          <p className="text-sm font-medium">Count the fee against someone? (optional)</p>
          <p className="mb-2 text-xs text-muted-foreground">Choose a name or reference to take the fee off that balance. Leave both empty to keep it as a separate cost.</p>
          <div className="flex flex-wrap gap-2">
            <PersonReferenceFields prefix="fee" value={feeFor} onChange={(changes) => setFeeFor((who) => ({ ...who, ...changes }))} />
          </div>
        </div>
      )}

      {differencePence !== 0 && (
        <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            {formatCurrency(Math.abs(differencePence) / 100)} {differencePence < 0 ? "less" : "more"} than expected
            {feePence - differencePence >= 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  setTypedAmount(bankedAmount);
                  setTypedFee(pounds(feePence - differencePence));
                }}
                data-testid="button-difference-is-fee"
              >
                {feePence - differencePence === 0 ? "No fee was taken" : `The fee was ${formatCurrency((feePence - differencePence) / 100)}`}
              </Button>
            )}
          </div>
          <Label htmlFor="adjustment-reason">Or give a reason *</Label>
          <Input
            id="adjustment-reason"
            value={adjustmentReason}
            onChange={(e) => setAdjustmentReason(e.target.value)}
            placeholder="e.g. Bank charge, short paid"
            data-testid="input-adjustment-reason"
          />
        </div>
      )}

      <div className="space-y-1">
        <Label htmlFor="deposit-notes">Notes</Label>
        <Textarea id="deposit-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any notes about this deposit..." className="resize-none" data-testid="input-deposit-notes" />
      </div>
    </>
  );

  // ---------- step 1: where the money came from ----------
  const bankingPicker = (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="What are you banking?">
      {([
        { value: "posted", icon: Receipt, title: "Posted vouchers", text: "Money for vouchers you posted to a voucher company or a voucher processor." },
        { value: "direct", icon: Landmark, title: "Direct banking", text: "A donor asked the voucher company to pay you straight into the bank. No voucher was received." },
      ] as const).map(({ value, icon: Icon, title, text }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={banking === value}
          onClick={() => banking !== value && chooseBanking(value)}
          className={cn("rounded-md border p-3 text-left transition-colors", banking === value ? "border-primary bg-primary/5" : "hover:bg-muted/50")}
          data-testid={`banking-${value}`}
        >
          <div className="flex items-center gap-2 font-medium"><Icon className="h-4 w-4" />{title}</div>
          <p className="mt-1 text-xs text-muted-foreground">{text}</p>
        </button>
      ))}
    </div>
  );

  const sourcePicker = (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Choose where the money came from to see posted vouchers ready to bank:</p>
      {companiesWithPosted.length === 0 && agentsWithPosted.length === 0 ? (
        <EmptyState icon={Building2} title="No posted vouchers" description="There are no posted vouchers ready to bank. Create a batch first, or choose direct banking above." className="py-8" />
      ) : (
        [
          {
            title: "Voucher companies",
            items: companiesWithPosted.map((c) => ({ kind: "company" as const, id: c.company.id, name: c.company.name, qty: c.totalQuantity ?? c.voucherCount, total: c.totalAmount })),
          },
          {
            title: "Voucher processors",
            items: agentsWithPosted.map((a) => ({ kind: "agent" as const, id: a.company.id, name: a.company.name, feePercent: a.company.feePercent, qty: a.totalQuantity ?? a.voucherCount, total: a.totalAmount })),
          },
        ]
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <div key={group.title} className="space-y-2">
              <h4 className="text-sm font-medium">{group.title}</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                {group.items.map((item) => (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    className="flex items-center justify-between rounded-md border p-3 text-left hover:bg-muted/50"
                    onClick={() => chooseSource({ kind: item.kind, id: item.id, name: item.name, feePercent: "feePercent" in item ? item.feePercent : null })}
                    data-testid={`card-${item.kind}-${item.id}`}
                  >
                    <div>
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-muted-foreground">Qty {item.qty}</div>
                    </div>
                    <span className="font-medium">{formatCurrency(item.total)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))
      )}
    </div>
  );

  // ---------- step 2: choose vouchers ----------
  const columns: Column<VoucherWithRelations>[] = [
    { key: "dateReceived", header: "Received", value: (v) => String(v.dateReceived), render: (v) => formatDate(v.dateReceived), className: "whitespace-nowrap" },
    { key: "voucherNumber", header: "Voucher no.", value: (v) => v.voucherNumber || "", render: (v) => v.voucherNumber || "-" },
    ...(source?.kind === "agent"
      ? [{ key: "company", header: "Company", value: (v: VoucherWithRelations) => v.voucherCompany?.name || "", render: (v: VoucherWithRelations) => v.voucherCompany?.name || "-" } as Column<VoucherWithRelations>]
      : []),
    { key: "type", header: "Type" },
    { key: "receivedFrom", header: "Received from", value: (v) => v.receivedFrom?.name || "", render: (v) => v.receivedFrom?.name || "-" },
    { key: "reference", header: "Reference", value: (v) => v.reference?.reference || "", render: (v) => v.reference?.reference || "-" },
    { key: "batch", header: "Batch", value: (v) => (v.batchId && batchRef[v.batchId]) || "", render: (v) => (v.batchId && batchRef[v.batchId]) || "-" },
    { key: "amount", header: "Amount", value: (v) => parseFloat(v.amount), render: (v) => formatCurrency(v.amount), className: "text-right" },
    { key: "quantity", header: "Qty", value: (v) => v.quantity, className: "text-right" },
    {
      key: "bank",
      header: "Bank qty",
      sortable: false,
      className: "text-right",
      render: (v) =>
        !selectedIds.includes(v.id) ? (
          <span className="text-muted-foreground">-</span>
        ) : v.quantity > 1 ? (
          <Input
            type="number"
            min={1}
            max={v.quantity}
            value={qtyFor(v)}
            onChange={(e) => setLineQty(v, e.target.value)}
            onClick={(e) => e.stopPropagation()}
            className="ml-auto h-8 w-16 text-right"
            aria-label={`How many of voucher ${v.voucherNumber || ""} to bank`}
            data-testid={`input-bank-qty-${v.id}`}
          />
        ) : (
          "1"
        ),
    },
    {
      key: "value",
      header: "Value",
      value: (v) => parseFloat(v.amount) * v.quantity,
      render: (v) => formatCurrency((pence(v.amount) * (selectedIds.includes(v.id) ? qtyFor(v) : v.quantity)) / 100),
      className: "text-right font-medium",
    },
    {
      key: "adjust",
      header: "Adjust",
      sortable: false,
      className: "whitespace-nowrap text-right",
      render: (v) =>
        selectedIds.includes(v.id) ? (
          <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
            <Button type="button" variant="outline" size="icon" className="h-7 w-7" onClick={() => adjustFrom(v, true)} title="One of these is missing" aria-label={`Mark one ${formatCurrency(v.amount)} voucher as missing`} data-testid={`button-missing-${v.id}`}>
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Button type="button" variant="outline" size="icon" className="h-7 w-7" onClick={() => adjustFrom(v, false)} title="There was one extra" aria-label={`Add one extra ${formatCurrency(v.amount)} voucher`} data-testid={`button-extra-${v.id}`}>
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </span>
        ) : null,
    },
  ];

  const filters: FilterDef<VoucherWithRelations>[] = [
    { key: "batch", label: "Batch", type: "select", value: (v) => (v.batchId && batchRef[v.batchId]) || undefined },
    { key: "receivedFrom", label: "Received from", type: "select", value: (v) => v.receivedFrom?.name },
    { key: "reference", label: "Reference", type: "select", value: (v) => v.reference?.reference },
    ...(source?.kind === "agent" ? [{ key: "company", label: "Company", type: "select", value: (v: VoucherWithRelations) => v.voucherCompany?.name } as FilterDef<VoucherWithRelations>] : []),
    { key: "type", label: "Type", type: "select", value: (v) => v.type },
    { key: "amount", label: "Amount", type: "numberRange", value: (v) => parseFloat(v.amount) },
    { key: "received", label: "Received", type: "dateRange", value: (v) => v.dateReceived },
  ];

  const voucherStep = source && (
    // min-w-0 lets a wide table scroll inside the dialog instead of stretching it.
    <div className="min-w-0 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">{source.name}</h3>
          <p className="text-sm text-muted-foreground">Tick the vouchers that were banked. For a line of several vouchers you can bank only some; the rest stay posted.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => chooseSource(null)}>
          Change
        </Button>
      </div>

      {details}

      <DataTable
        data={vouchers}
        columns={columns}
        isLoading={vouchersLoading}
        selectable
        selectedIds={selectedIds}
        onSelectionChange={(ids) => {
          setSelectedIds(ids);
          // Forget part-quantities of lines that are no longer ticked.
          setBankQty((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => ids.includes(id))));
        }}
        searchPlaceholder="Search voucher no., person, reference, batch, amount..."
        searchFields={["notes", "accountNumber"]}
        filters={filters}
        summary={(rows) => (
          <span>
            Showing {rows.length} line(s), {rows.reduce((s, v) => s + v.quantity, 0)} voucher(s),{" "}
            {formatCurrency(rows.reduce((s, v) => s + pence(v.amount) * v.quantity, 0) / 100)}
          </span>
        )}
        emptyMessage="No posted vouchers here"
      />

      <div className="space-y-2 rounded-md border bg-muted/30 p-4">
        <h4 className="text-sm font-medium">Too many or too few vouchers?</h4>
        <p className="text-xs text-muted-foreground">
          If they paid for a different number than you sent, record it here against the right person or reference. Use − or + on a ticked voucher above, or add a line.
        </p>
        <DepositLinesEditor
          mode="adjustment"
          lines={lines}
          onChange={setLines}
          onAdd={() => setLines((all) => [...all, newLine({ voucherCompanyId: source.kind === "company" ? source.id : companies.length === 1 ? companies[0].id : "" })])}
          companies={source.kind === "agent" ? companies : undefined}
        />
      </div>

      {totals}
    </div>
  );

  // ---------- direct banking ----------
  const directStep = (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label>Voucher company that paid *</Label>
        <div data-testid="direct-company">
          <AutoCompleteDropdown
            value={directCompany.id}
            displayValue={directCompany.label}
            options={companies.map((c) => ({ id: c.id, label: c.name }))}
            placeholder="Type the company's name..."
            onValueChange={(label, id) => setDirectCompany({ id, label })}
            onCreateNew={createCompany}
          />
        </div>
      </div>
      {details}
      <div className="space-y-2 rounded-md border bg-muted/30 p-4">
        <h4 className="text-sm font-medium">Who was it from, and what for?</h4>
        <DepositLinesEditor mode="direct" lines={lines} onChange={setLines} onAdd={() => setLines((all) => [...all, newDirectLine()])} />
      </div>
      {totals}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-h-[92vh] max-w-7xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record Deposit</DialogTitle>
          <DialogDescription>Record money that has been paid into the bank.</DialogDescription>
        </DialogHeader>
        {!source && bankingPicker}
        {isDirect ? directStep : source ? voucherStep : sourcePicker}
        <div className="flex items-center justify-end gap-3 pt-2">
          {problem && (isDirect || source) && <p className="mr-auto text-sm text-muted-foreground" data-testid="text-deposit-problem">{problem}</p>}
          <Button variant="outline" onClick={close} data-testid="button-cancel">Cancel</Button>
          {(source || isDirect) && (
            <Button onClick={() => mutation.mutate()} disabled={!canSave} data-testid="button-record-deposit-submit">
              {mutation.isPending ? "Recording..." : `Record deposit of ${bankedPence === null ? "—" : formatCurrency(bankedPence / 100)}`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
