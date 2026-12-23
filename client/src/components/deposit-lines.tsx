import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { AutoCompleteDropdown } from "@/components/auto-complete-dropdown";
import { MoneyInput } from "@/components/money-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { pence, type DraftLine, type LineMode, type PersonReference } from "@/lib/deposit-math";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Name, Reference, VoucherCompany } from "@shared/schema";

const fieldLabel = "mb-1 block text-xs text-muted-foreground";

interface PersonReferenceFieldsProps {
  value: PersonReference;
  onChange: (changes: Partial<PersonReference>) => void;
  prefix: string;
  testId?: string;
}

/** Optional person and reference pickers; new ones can be typed in on the spot. */
export function PersonReferenceFields({ value, onChange, prefix, testId = "" }: PersonReferenceFieldsProps) {
  const { toast } = useToast();
  const { data: names = [] } = useQuery<Name[]>({ queryKey: ["/api/names"] });
  const { data: references = [] } = useQuery<Reference[]>({ queryKey: ["/api/references"] });

  const create = async <T extends { id: string }>(url: string, body: object, what: string): Promise<T | null> => {
    try {
      const row = (await (await apiRequest("POST", url, body)).json()) as T;
      queryClient.invalidateQueries({ queryKey: [url] });
      return row;
    } catch (error: any) {
      toast({ title: `Could not add ${what}`, description: error?.message?.replace(/^\d+: /, ""), variant: "destructive" });
      return null;
    }
  };

  return (
    <>
      <label className="min-w-36 flex-1" data-testid={`${prefix}-name${testId}`}>
        <span className={fieldLabel}>Received from</span>
        <AutoCompleteDropdown
          value={value.receivedFromId}
          displayValue={value.receivedFrom}
          options={names.map((n) => ({ id: n.id, label: n.name }))}
          placeholder="Name (optional)"
          onValueChange={(label, id) => onChange({ receivedFrom: label, receivedFromId: id })}
          onCreateNew={async (name) => {
            const row = await create<Name>("/api/names", { name }, "name");
            if (row) onChange({ receivedFrom: row.name, receivedFromId: row.id });
          }}
        />
      </label>
      <label className="min-w-36 flex-1" data-testid={`${prefix}-reference${testId}`}>
        <span className={fieldLabel}>Reference</span>
        <AutoCompleteDropdown
          value={value.referenceId}
          displayValue={value.reference}
          options={references.map((r) => ({ id: r.id, label: r.reference }))}
          placeholder="Reference (optional)"
          onValueChange={(label, id) => onChange({ reference: label, referenceId: id })}
          onCreateNew={async (reference) => {
            const row = await create<Reference>("/api/references", { reference }, "reference");
            if (row) onChange({ reference: row.reference, referenceId: row.id });
          }}
        />
      </label>
    </>
  );
}

interface DepositLinesEditorProps {
  mode: LineMode;
  lines: DraftLine[];
  onChange: (update: (lines: DraftLine[]) => DraftLine[]) => void;
  /** Adds an empty line; the parent knows which company it should start with. */
  onAdd: () => void;
  /** Companies to choose from per line; leave out when every line is from the same one. */
  companies?: VoucherCompany[];
}

/**
 * Lines recorded while banking: vouchers that turned out extra or missing, or
 * money the voucher company paid straight in. Each can go against a person and
 * a reference, and new ones can be typed in on the spot.
 */
export function DepositLinesEditor({ mode, lines, onChange, onAdd, companies }: DepositLinesEditorProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const lineCount = useRef(lines.length);

  // A new line takes the cursor, so it can be filled in without the mouse.
  useEffect(() => {
    if (lines.length > lineCount.current) {
      const rows = boxRef.current?.querySelectorAll("[data-line]");
      rows?.[rows.length - 1]?.querySelector<HTMLElement>("input, button")?.focus();
    }
    lineCount.current = lines.length;
  }, [lines.length]);

  const patch = (key: string, changes: Partial<DraftLine>) =>
    onChange((all) => all.map((line) => (line.key === key ? { ...line, ...changes } : line)));

  return (
    <div ref={boxRef} className="space-y-2">
      {lines.map((line, index) => (
        <div key={line.key} data-line className="flex flex-wrap items-end gap-2 rounded-md border bg-background p-2" data-testid={`deposit-line-${index}`}>
          {mode === "adjustment" && (
            <>
              <div className="w-36">
                <span className={fieldLabel}>What happened</span>
                <Select value={line.missing ? "missing" : "extra"} onValueChange={(v) => patch(line.key, { missing: v === "missing" })}>
                  <SelectTrigger aria-label="Missing or extra" data-testid={`line-kind-${index}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="missing">Missing (−)</SelectItem>
                    <SelectItem value="extra">Extra (+)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="w-16">
                <span className={fieldLabel}>How many</span>
                <Input
                  inputMode="numeric"
                  value={line.quantity}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => /^\d{0,5}$/.test(e.target.value) && patch(line.key, { quantity: e.target.value })}
                  data-testid={`line-quantity-${index}`}
                />
              </label>
            </>
          )}
          {companies && (
            <div className="min-w-36 flex-1">
              <span className={fieldLabel}>Voucher company</span>
              <Select value={line.voucherCompanyId} onValueChange={(v) => patch(line.key, { voucherCompanyId: v })}>
                <SelectTrigger aria-label="Voucher company" data-testid={`line-company-${index}`}><SelectValue placeholder="Choose..." /></SelectTrigger>
                <SelectContent>
                  {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {mode === "adjustment" && (
            <div className="w-20">
              <span className={fieldLabel}>Type</span>
              <Select value={line.type} onValueChange={(v) => patch(line.key, { type: v })}>
                <SelectTrigger aria-label="Type" data-testid={`line-type-${index}`}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PPV">PPV</SelectItem>
                  <SelectItem value="ACC">ACC</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <PersonReferenceFields value={line} onChange={(changes) => patch(line.key, changes)} testId={`-${index}`} prefix="line" />
          <label className="w-24">
            <span className={fieldLabel}>{mode === "direct" ? "Amount *" : "Each *"}</span>
            <MoneyInput
              value={line.amount}
              onValueChange={(amount) => patch(line.key, { amount })}
              onKeyDown={(e) => {
                // Enter on the last amount starts the next line.
                if (e.key === "Enter" && index === lines.length - 1 && pence(line.amount)) {
                  e.preventDefault();
                  onAdd();
                }
              }}
              placeholder="0.00"
              data-testid={`line-amount-${index}`}
            />
          </label>
          <Button type="button" variant="ghost" size="icon" onClick={() => onChange((all) => all.filter((l) => l.key !== line.key))} aria-label="Remove line" data-testid={`line-remove-${index}`}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={onAdd} data-testid="button-add-deposit-line">
        <Plus className="mr-1.5 h-4 w-4" />
        {mode === "direct" ? "Add another person or reference" : "Add extra or missing vouchers"}
      </Button>
    </div>
  );
}
