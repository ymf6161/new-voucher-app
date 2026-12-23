import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Edit2, Plus, Minus, Save, X, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { DepositLinesEditor, PersonReferenceFields } from "@/components/deposit-lines";
import { NOBODY, personProblem, linePayload, linePence, lineProblem, newLine, pence, pounds, type DraftLine } from "@/lib/deposit-math";
import { entryLabel } from "@/lib/voucher-rules";
import { formatCurrency, formatDate } from "@/lib/format";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { DepositWithRelations, VoucherCompany, VoucherWithRelations } from "@shared/schema";

interface DepositDetailsDialogProps {
  deposit: DepositWithRelations | null;
  onClose: () => void;
}

export function DepositDetailsDialog({ deposit, onClose }: DepositDetailsDialogProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedAmount, setEditedAmount] = useState("");
  const [editedNotes, setEditedNotes] = useState("");
  const [editedFee, setEditedFee] = useState("");
  const [feeFor, setFeeFor] = useState(NOBODY);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>([]);
  const [showRemoveVoucherConfirm, setShowRemoveVoucherConfirm] = useState<string | null>(null);
  const { toast } = useToast();
  const showError = (title: string) => (error: any) =>
    toast({ title, description: error?.message?.replace(/^\d+: /, "") || "Please try again.", variant: "destructive" });
  const refresh = () => {
    for (const key of ["/api/deposits", "/api/vouchers", "/api/batches", "/api/dashboard/stats"]) queryClient.invalidateQueries({ queryKey: [key] });
  };

  const { data: companies = [] } = useQuery<VoucherCompany[]>({ queryKey: ["/api/voucher-companies"], enabled: !!deposit && isEditing });

  const { data: depositVouchers = [], isLoading: isLoadingVouchers } = useQuery<VoucherWithRelations[]>({
    queryKey: ["/api/vouchers", "deposit", deposit?.id],
    queryFn: async () => {
      if (!deposit) return [];
      const res = await apiRequest("GET", `/api/vouchers?depositId=${deposit.id}`);
      return res.json();
    },
    enabled: !!deposit,
    staleTime: 0,
  });

  const { data: availableVouchers = [] } = useQuery<VoucherWithRelations[]>({
    queryKey: ["/api/vouchers", "posted", deposit?.agentId || deposit?.voucherCompanyId, "forAdd"],
    queryFn: async () => {
      if (!deposit) return [];
      const filter = deposit.agentId ? `agentId=${deposit.agentId}` : `companyId=${deposit.voucherCompanyId}`;
      const res = await apiRequest("GET", `/api/vouchers?${filter}&status=posted`);
      return res.json();
    },
    enabled: !!deposit && isEditing,
    staleTime: 0,
  });

  const depositId = deposit?.id;
  // Start from what is stored each time editing begins; adding or removing
  // vouchers in between keeps what has been typed.
  useEffect(() => {
    if (!deposit) return;
    setEditedAmount(pounds(pence(deposit.amountBanked)));
    setEditedFee(pence(deposit.feeAmount) ? pounds(pence(deposit.feeAmount)) : "");
    setFeeFor({
      receivedFromId: deposit.feeReceivedFromId || "", receivedFrom: deposit.feeReceivedFrom?.name || "",
      referenceId: deposit.feeReferenceId || "", reference: deposit.feeReference?.reference || "",
    });
    setEditedNotes(deposit.notes || "");
    setAdjustmentReason(deposit.adjustmentReason || "");
    setSelectedVoucherIds([]);
    setLines([]);
  }, [depositId, isEditing]);

  const updateDepositMutation = useMutation({
    mutationFn: async () => {
      if (!deposit) return;
      return apiRequest("PATCH", `/api/deposits/${deposit.id}`, {
        notes: editedNotes,
        feeReceivedFromId: feeFor.receivedFromId || null,
        feeReferenceId: feeFor.referenceId || null,
        // Sent only when changed: changing the money can ask for a reason.
        ...(moneyChanged ? { amountBanked: pounds(pence(editedAmount)), feeAmount: pounds(pence(editedFee)) } : {}),
        ...(moneyChanged || adjustmentReason !== (deposit.adjustmentReason || "") ? { adjustmentReason: adjustmentReason.trim() || null } : {}),
      });
    },
    onSuccess: () => {
      refresh();
      toast({
        title: "Deposit updated",
        description: "The deposit has been updated successfully.",
      });
      setIsEditing(false);
    },
    onError: showError("Could not update deposit"),
  });

  const addVouchersMutation = useMutation({
    mutationFn: async (voucherIds: string[]) => {
      if (!deposit) return;
      return apiRequest("POST", `/api/deposits/${deposit.id}/vouchers`, { voucherIds });
    },
    onSuccess: () => {
      refresh();
      toast({
        title: "Vouchers added",
        description: "The vouchers have been added to the deposit.",
      });
      setSelectedVoucherIds([]);
    },
    onError: showError("Could not add vouchers"),
  });

  const addLinesMutation = useMutation({
    mutationFn: async () => apiRequest("POST", `/api/deposits/${deposit!.id}/adjustments`, { lines: lines.map(linePayload) }),
    onSuccess: () => {
      refresh();
      setLines([]);
      toast({ title: "Extra or missing vouchers recorded" });
    },
    onError: showError("Could not record the lines"),
  });

  const removeVoucherMutation = useMutation({
    mutationFn: async (voucherId: string) => {
      if (!deposit) return;
      return apiRequest("DELETE", `/api/deposits/${deposit.id}/vouchers/${voucherId}`);
    },
    onSuccess: () => {
      refresh();
      toast({
        title: "Removed from deposit",
      });
      setShowRemoveVoucherConfirm(null);
    },
    onError: showError("Could not remove voucher"),
  });

  const totalPence = depositVouchers.reduce((sum, v) => sum + pence(v.amount) * v.quantity, 0);
  const shownAmount = isEditing ? pence(editedAmount) : pence(deposit?.amountBanked);
  const shownFee = isEditing ? pence(editedFee) : pence(deposit?.feeAmount);
  const differencePence = isLoadingVouchers ? 0 : shownAmount - (totalPence - shownFee);
  const moneyChanged = !!deposit && (pence(editedAmount) !== pence(deposit.amountBanked) || pence(editedFee) !== pence(deposit.feeAmount));
  const needsReason = moneyChanged && differencePence !== 0 && !adjustmentReason.trim();
  const isDirect = depositVouchers.some((v) => v.entryType === "direct");
  const removing = depositVouchers.find((v) => v.id === showRemoveVoucherConfirm);
  const problem = lineProblem(lines);

  const handleClose = () => {
    setIsEditing(false);
    onClose();
  };

  if (!deposit) return null;

  return (
    <>
      <Dialog open={!!deposit} onOpenChange={(open) => !open && handleClose()}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2">
              <span>Deposit: {deposit.reference || "No Reference"}</span>
              {!isEditing && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  data-testid="button-edit-deposit"
                >
                  <Edit2 className="h-4 w-4 mr-2" />
                  Edit
                </Button>
              )}
            </DialogTitle>
            <DialogDescription>
              Deposited to {deposit.bank?.name} on {formatDate(deposit.dateDeposited)}
            </DialogDescription>
          </DialogHeader>

          <div className="min-w-0 space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 p-4 bg-muted/50 rounded-md">
              <div>
                <Label className="text-muted-foreground text-xs">From</Label>
                <p className="font-medium">{deposit.recipient?.name || deposit.voucherCompany?.name}</p>
              </div>
              <div>
                <Label className="text-muted-foreground text-xs">Voucher Total</Label>
                <p className="font-medium">{formatCurrency(totalPence / 100)}</p>
              </div>
              <div>
                <Label className="text-muted-foreground text-xs">Fee</Label>
                {isEditing ? (
                  <MoneyInput value={editedFee} onValueChange={setEditedFee} placeholder="0.00" className="h-8" data-testid="input-edit-fee" />
                ) : (
                  <>
                    <p className="font-medium">{formatCurrency(shownFee / 100)}</p>
                    {(deposit.feeReceivedFrom || deposit.feeReference) && (
                      <p className="text-xs text-muted-foreground" data-testid="text-fee-for">
                        from {[deposit.feeReceivedFrom?.name, deposit.feeReference?.reference].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </>
                )}
              </div>
              <div>
                <Label className="text-muted-foreground text-xs">Banked Amount</Label>
                {isEditing ? (
                  <MoneyInput
                    value={editedAmount}
                    onValueChange={setEditedAmount}
                    className="h-8"
                    data-testid="input-edit-banked-amount"
                  />
                ) : (
                  <p className="font-medium">
                    {formatCurrency(deposit.amountBanked)}
                  </p>
                )}
              </div>
              <div>
                <Label className="text-muted-foreground text-xs">Difference</Label>
                <p className={`font-medium ${differencePence ? "text-amber-600" : "text-emerald-600"}`} data-testid="text-deposit-difference">
                  {formatCurrency(differencePence / 100)}
                </p>
              </div>
            </div>

            {isEditing && shownFee > 0 && (
              <div className="rounded-md border bg-muted/30 p-4" data-testid="fee-link">
                <p className="text-sm font-medium">Count the fee against someone? (optional)</p>
                <p className="mb-2 text-xs text-muted-foreground">Choose a name or reference to take the fee off that balance. Leave both empty to keep it as a separate cost.</p>
                <div className="flex flex-wrap gap-2">
                  <PersonReferenceFields prefix="fee" value={feeFor} onChange={(changes) => setFeeFor((who) => ({ ...who, ...changes }))} />
                </div>
              </div>
            )}

            {isEditing && differencePence !== 0 && (
              <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/20">
                <div className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" />
                  {formatCurrency(Math.abs(differencePence) / 100)} {differencePence < 0 ? "less" : "more"} than expected
                </div>
                <Label htmlFor="adjustmentReason" className="text-sm">Reason</Label>
                <Input
                  id="adjustmentReason"
                  value={adjustmentReason}
                  onChange={(e) => setAdjustmentReason(e.target.value)}
                  placeholder="e.g. Bank charge, short paid"
                  data-testid="input-adjustment-reason"
                />
              </div>
            )}

            {isEditing && (
              <div>
                <Label htmlFor="notes" className="text-sm">Notes</Label>
                <Textarea
                  id="notes"
                  value={editedNotes}
                  onChange={(e) => setEditedNotes(e.target.value)}
                  placeholder="Add notes about this deposit..."
                  className="resize-none"
                  data-testid="input-edit-notes"
                />
              </div>
            )}

            {!isEditing && deposit.adjustmentAmount && Number(deposit.adjustmentAmount) !== 0 && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/20" data-testid="text-deposit-adjustment">
                <span className="font-medium">Difference of {formatCurrency(deposit.adjustmentAmount)}</span>
                {deposit.adjustmentReason && <span className="text-muted-foreground"> · {deposit.adjustmentReason}</span>}
              </div>
            )}

            {!isEditing && deposit.notes && (
              <div className="p-3 border rounded-md">
                <Label className="text-muted-foreground text-xs">Notes</Label>
                <p className="text-sm mt-1">{deposit.notes}</p>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-3">
                <Label className="text-sm font-medium">Vouchers in this Deposit</Label>
                {isEditing && (
                  <span className="text-xs text-muted-foreground">
                    {depositVouchers.length} voucher(s)
                  </span>
                )}
              </div>
              <div className="border rounded-md max-h-[250px] overflow-y-auto">
                {isLoadingVouchers ? (
                  <div className="p-8 text-center text-muted-foreground">Loading vouchers...</div>
                ) : depositVouchers.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground">No vouchers in this deposit</div>
                ) : (
                  depositVouchers.map((voucher) => (
                    <div
                      key={voucher.id}
                      className="p-3 border-b last:border-0 flex items-center gap-3"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-medium">#{voucher.voucherNumber || "N/A"}</span>
                          <span className="text-muted-foreground">{voucher.type}</span>
                          {entryLabel(voucher) && <Badge variant="outline" className={voucher.quantity < 0 ? "border-destructive/40 text-destructive" : ""}>{entryLabel(voucher)}</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {[formatDate(voucher.dateReceived), voucher.receivedFrom?.name, voucher.reference?.reference].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-medium">{formatCurrency(voucher.amount)}</div>
                        {voucher.quantity !== 1 && (
                          <div className={`text-xs ${voucher.quantity < 0 ? "text-destructive" : "text-muted-foreground"}`}>x{voucher.quantity}</div>
                        )}
                      </div>
                      {isEditing && depositVouchers.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setShowRemoveVoucherConfirm(voucher.id)}
                          title="Remove from deposit"
                          data-testid={`button-remove-voucher-${voucher.id}`}
                        >
                          <Minus className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {isEditing && !isDirect && (
              <div className="space-y-2 rounded-md border bg-muted/30 p-4">
                <Label className="text-sm font-medium">Too many or too few vouchers?</Label>
                <DepositLinesEditor
                  mode="adjustment"
                  lines={lines}
                  onChange={setLines}
                  onAdd={() => setLines((all) => [...all, newLine({ voucherCompanyId: deposit.agentId ? "" : deposit.voucherCompanyId || "" })])}
                  companies={deposit.agentId ? companies : undefined}
                />
                {lines.length > 0 && (
                  <div className="flex items-center gap-3">
                    <Button size="sm" onClick={() => addLinesMutation.mutate()} disabled={!!problem || addLinesMutation.isPending} data-testid="button-save-lines">
                      Record {formatCurrency(lines.reduce((sum, line) => sum + linePence(line), 0) / 100)}
                    </Button>
                    {problem && <span className="text-xs text-muted-foreground">{problem}</span>}
                  </div>
                )}
              </div>
            )}

            {isEditing && !isDirect && availableVouchers.length > 0 && (
              <div>
                <Label className="text-sm font-medium mb-3 block">Add More Vouchers</Label>
                <div className="border rounded-md max-h-[200px] overflow-y-auto">
                  {availableVouchers.map((voucher) => (
                    <div
                      key={voucher.id}
                      className="p-3 border-b last:border-0 flex items-center gap-3 hover:bg-muted/30"
                    >
                      <Checkbox
                        checked={selectedVoucherIds.includes(voucher.id)}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setSelectedVoucherIds([...selectedVoucherIds, voucher.id]);
                          } else {
                            setSelectedVoucherIds(selectedVoucherIds.filter(id => id !== voucher.id));
                          }
                        }}
                        data-testid={`checkbox-add-voucher-${voucher.id}`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-medium">#{voucher.voucherNumber || "N/A"}</span>
                          <span className="text-muted-foreground">{voucher.type}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatDate(voucher.dateReceived)}
                        </div>
                      </div>
                      <div className="font-medium">{formatCurrency(voucher.amount)}</div>
                    </div>
                  ))}
                </div>
                {selectedVoucherIds.length > 0 && (
                  <Button
                    className="mt-2"
                    size="sm"
                    onClick={() => addVouchersMutation.mutate(selectedVoucherIds)}
                    disabled={addVouchersMutation.isPending}
                    data-testid="button-add-selected-vouchers"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add {selectedVoucherIds.length} Voucher(s)
                  </Button>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="flex-wrap gap-2">
            {isEditing ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => setIsEditing(false)}
                  data-testid="button-cancel-edit"
                >
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
                <Button
                  onClick={() => updateDepositMutation.mutate()}
                  disabled={updateDepositMutation.isPending || needsReason || (shownFee > 0 && !!personProblem(feeFor)) || editedAmount === ""}
                  data-testid="button-save-deposit"
                >
                  <Save className="h-4 w-4 mr-2" />
                  Save Changes
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={handleClose} data-testid="button-close-deposit-details">
                Close
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!showRemoveVoucherConfirm} onOpenChange={(open) => !open && setShowRemoveVoucherConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Remove Voucher from Deposit
            </AlertDialogTitle>
            <AlertDialogDescription>
              {removing && entryLabel(removing)
                ? "This line was recorded when banking. It will be taken off the deposit and kept as cancelled."
                : 'The voucher will be marked as "posted" and can be added to another deposit.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-remove">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => showRemoveVoucherConfirm && removeVoucherMutation.mutate(showRemoveVoucherConfirm)}
              disabled={removeVoucherMutation.isPending}
              data-testid="button-confirm-remove-voucher"
            >
              {removeVoucherMutation.isPending ? "Removing..." : "Remove Voucher"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
