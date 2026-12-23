import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BankFormDialog } from "@/components/bank-form-dialog";
import { useAuth } from "@/hooks/use-auth";
import type { Bank } from "@shared/schema";

const ADD_NEW = "__add-bank__";

interface BankSelectProps {
  id?: string;
  value: string;
  onValueChange: (bankId: string) => void;
}

/** Bank account picker. Owners and admins can also add an account from the list. */
export function BankSelect({ id, value, onValueChange }: BankSelectProps) {
  const { currentAccount } = useAuth();
  const canManage = currentAccount?.role === "owner" || currentAccount?.role === "admin";
  const [adding, setAdding] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { data: banks = [] } = useQuery<Bank[]>({ queryKey: ["/api/banks"] });
  const active = banks.filter((bank) => !bank.isArchived);

  return (
    <>
      <Select value={value} onValueChange={(next) => (next === ADD_NEW ? setAdding(true) : onValueChange(next))}>
        <SelectTrigger ref={triggerRef} id={id} data-testid="select-bank"><SelectValue placeholder="Select bank..." /></SelectTrigger>
        <SelectContent>
          {active.map((bank) => <SelectItem key={bank.id} value={bank.id}>{bank.name}</SelectItem>)}
          {active.length === 0 && !canManage && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No bank accounts yet. Ask an owner or admin to add one.</p>
          )}
          {canManage && (
            <>
              {active.length > 0 && <SelectSeparator />}
              <SelectItem value={ADD_NEW} data-testid="option-add-bank">
                <span className="flex items-center gap-2 text-primary"><Plus className="h-4 w-4" />Add new bank account</span>
              </SelectItem>
            </>
          )}
        </SelectContent>
      </Select>
      <BankFormDialog
        open={adding}
        bank={null}
        onClose={() => setAdding(false)}
        onSaved={(bank) => onValueChange(bank.id)}
        // Back to the bank box, so keyboard users keep their place.
        returnFocusTo={triggerRef}
      />
    </>
  );
}
