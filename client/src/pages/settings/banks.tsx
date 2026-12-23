import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { BankFormDialog } from "@/components/bank-form-dialog";
import { PageHeader } from "@/components/page-header";
import { DataTable, Column } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import type { Bank } from "@shared/schema";

export default function Banks() {
  // Bank details print on remittances, so only owners and admins change them.
  const { currentAccount } = useAuth();
  const canManage = currentAccount?.role === "owner" || currentAccount?.role === "admin";
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editBank, setEditBank] = useState<Bank | null>(null);
  const [deleteBank, setDeleteBank] = useState<Bank | null>(null);
  const { toast } = useToast();

  const { data: banks = [], isLoading } = useQuery<Bank[]>({
    queryKey: ["/api/banks"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/banks/${id}`);
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/banks"] });
      setDeleteBank(null);
      toast({
        title: "Bank archived",
        description: "The bank has been archived and hidden from new entries.",
      });
    },
    onError: (error: any) => {
      console.error('Delete bank error:', error);
      toast({
        title: "Error",
        description: error?.message || "Failed to delete bank. It may have associated deposits.",
        variant: "destructive",
      });
      setDeleteBank(null);
    },
  });

  const handleClose = () => {
    setIsDialogOpen(false);
    setEditBank(null);
  };

  const handleEdit = (bank: Bank) => {
    setEditBank(bank);
    setIsDialogOpen(true);
  };

  const columns: Column<Bank>[] = [
    { key: "name", header: "Name", sortable: true },
    { key: "accountNumber", header: "Account Number", render: (b) => b.accountNumber || "-" },
    { key: "sortCode", header: "Sort Code", render: (b) => b.sortCode || "-" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Banks"
        description={canManage ? "Manage destination bank accounts for deposits" : "Only owners and admins can change bank accounts"}
      >
        <Button onClick={() => setIsDialogOpen(true)} disabled={!canManage} data-testid="button-add-bank">
          <Plus className="h-4 w-4 mr-2" />
          Add Bank
        </Button>
      </PageHeader>

      <Card>
        <CardContent className="pt-6">
          {!isLoading && banks.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="No banks yet"
              description="Add bank accounts where vouchers are deposited."
            >
              <Button onClick={() => setIsDialogOpen(true)} disabled={!canManage} data-testid="button-add-first-bank">
                <Plus className="h-4 w-4 mr-2" />
                Add First Bank
              </Button>
            </EmptyState>
          ) : (
            <DataTable
              data={banks}
              columns={columns}
              isLoading={isLoading}
              searchPlaceholder="Search banks..."
              searchFields={["name", "accountNumber"]}
              emptyMessage="No banks found"
              actions={(bank) => (
                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleEdit(bank)}
                    disabled={!canManage}
                    data-testid={`button-edit-${bank.id}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleteBank(bank)}
                    disabled={!canManage}
                    data-testid={`button-delete-${bank.id}`}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              )}
            />
          )}
        </CardContent>
      </Card>

      <BankFormDialog open={isDialogOpen} bank={editBank} onClose={handleClose} />

      <AlertDialog open={!!deleteBank} onOpenChange={(open) => !open && setDeleteBank(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Bank</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{deleteBank?.name}"? This will archive the bank and hide it from new entries.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteBank && deleteMutation.mutate(deleteBank.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-delete"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
