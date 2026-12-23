import { useEffect, type RefObject } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Bank } from "@shared/schema";

const bankFormSchema = z.object({
  name: z.string().min(1, "Name is required"),
  accountNumber: z.string().optional(),
  sortCode: z.string().optional(),
});

type BankFormValues = z.infer<typeof bankFormSchema>;

interface BankFormDialogProps {
  open: boolean;
  /** The bank to edit, or null to add a new one. */
  bank: Bank | null;
  onClose: () => void;
  /** Called with the new bank once it has been added. */
  onSaved?: (bank: Bank) => void;
  /** Where the cursor goes when the dialog closes. */
  returnFocusTo?: RefObject<HTMLElement>;
}

export function BankFormDialog({ open, bank, onClose, onSaved, returnFocusTo }: BankFormDialogProps) {
  const { toast } = useToast();
  const form = useForm<BankFormValues>({
    resolver: zodResolver(bankFormSchema),
    defaultValues: { name: "", accountNumber: "", sortCode: "" },
  });

  useEffect(() => {
    if (open) form.reset({ name: bank?.name || "", accountNumber: bank?.accountNumber || "", sortCode: bank?.sortCode || "" });
  }, [open, bank, form]);

  const mutation = useMutation({
    mutationFn: async (data: BankFormValues) => {
      const payload = { ...data, accountNumber: data.accountNumber || null, sortCode: data.sortCode || null };
      if (bank) {
        await apiRequest("PATCH", `/api/banks/${bank.id}`, payload);
        return null;
      }
      return (await apiRequest("POST", "/api/banks", payload)).json() as Promise<Bank>;
    },
    onSuccess: (created) => {
      if (created) {
        // Show it in open lists straight away, so it can be selected.
        queryClient.setQueryData<Bank[]>(["/api/banks"], (banks) => (banks ? [...banks, created] : banks));
        onSaved?.(created);
      }
      queryClient.invalidateQueries({ queryKey: ["/api/banks"] });
      toast({ title: created ? "Bank added" : "Bank updated" });
      onClose();
    },
    onError: (error: any) => {
      toast({ title: "Could not save bank", description: error?.message?.replace(/^\d+: /, ""), variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          if (!returnFocusTo?.current) return;
          event.preventDefault();
          returnFocusTo.current.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{bank ? "Edit Bank" : "Add New Bank"}</DialogTitle>
          <DialogDescription>
            {bank ? "Update the bank details below." : "Enter the bank details below."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((data) => mutation.mutate(data))} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name *</FormLabel>
                  <FormControl>
                    <Input {...field} data-testid="input-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="accountNumber"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Account Number</FormLabel>
                    <FormControl>
                      <Input {...field} data-testid="input-account-number" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="sortCode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sort Code</FormLabel>
                    <FormControl>
                      <Input {...field} data-testid="input-sort-code" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <Button type="button" variant="outline" onClick={onClose} data-testid="button-cancel">
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending} data-testid="button-save">
                {mutation.isPending ? "Saving..." : bank ? "Update" : "Add Bank"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
