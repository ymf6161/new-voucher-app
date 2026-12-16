import { useState } from "react";
import { Download, Lock, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { LEGAL } from "@/legal/company";

const clean = (err: unknown) => (err instanceof Error ? err.message.replace(/^\d+: /, "") : String(err));

export default function YourData() {
  const { currentAccount, logout } = useAuth();
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [closing, setClosing] = useState(false);
  const isOwner = currentAccount?.role === "owner";

  const download = async () => {
    setExporting(true);
    try {
      const data = await (await apiRequest("GET", "/api/export")).json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `voucherflow-${(currentAccount?.name || "export").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast({ title: "Download failed", description: clean(err), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  const close = async () => {
    setClosing(true);
    try {
      await apiRequest("POST", "/api/account/close", { name: confirmName });
      toast({ title: "Account closed", description: "Nobody can open its records any more." });
      logout();
    } catch (err) {
      toast({ title: "Could not close the account", description: clean(err), variant: "destructive" });
      setClosing(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Your data" description="Everything your organisation keeps in VoucherFlow belongs to you." />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Download className="h-4 w-4" /> Download all data</CardTitle>
          <CardDescription>
            Every voucher, batch, deposit, name, company, reference, bank and setting, plus your team list, in one JSON file
            you can keep or move to another system. For spreadsheets, use the Excel exports in Reports.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={download} disabled={exporting} data-testid="button-export-all">{exporting ? "Preparing…" : "Download everything"}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><ShieldAlert className="h-4 w-4" /> Privacy requests</CardTitle>
          <CardDescription>
            If someone whose details you hold (for example a donor) asks to see, correct or erase them, you can do it here: find them
            under Names, edit or archive them, and use Reports to see their vouchers. Questions about how we handle data:{" "}
            <a href={`mailto:${LEGAL.privacyEmail}`} className="text-primary underline">{LEGAL.privacyEmail}</a>.
          </CardDescription>
        </CardHeader>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-destructive"><Lock className="h-4 w-4" /> Close this account</CardTitle>
          <CardDescription>
            Closing locks the account for everyone in your team straight away. The records are not deleted at once: the law
            requires financial records to be kept for up to 6 years, after which they are erased. Download your data first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isOwner ? (
            <Button variant="destructive" onClick={() => setCloseOpen(true)} data-testid="button-close-account">Close {currentAccount?.name}</Button>
          ) : (
            <p className="text-sm text-muted-foreground">Only an owner can close the account.</p>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={closeOpen} onOpenChange={(o) => { setCloseOpen(o); if (!o) setConfirmName(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close {currentAccount?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Nobody in your team will be able to sign in to this account again. Type its name to confirm.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-name">Account name</Label>
            <Input id="confirm-name" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={currentAccount?.name} autoComplete="off" data-testid="input-confirm-close" />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it open</AlertDialogCancel>
            <Button variant="destructive" disabled={confirmName !== currentAccount?.name || closing} onClick={close} data-testid="button-confirm-close">
              {closing ? "Closing…" : "Close account"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
