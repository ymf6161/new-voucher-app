import { useState } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { TERMS_VERSION } from "@/legal/company";

const clean = (err: unknown) => (err instanceof Error ? err.message.replace(/^\d+: /, "") : String(err));

/** Shown when the terms changed since the person last agreed (or they never did). */
function AcceptTerms() {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const accept = async () => {
    setSaving(true);
    try {
      await apiRequest("POST", "/api/terms", { version: TERMS_VERSION });
      await queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
    } catch (err) {
      toast({ title: "Could not save", description: clean(err), variant: "destructive" });
      setSaving(false);
    }
  };
  return (
    <AuthLayout
      title={user?.termsVersion ? "Our terms have changed" : "Before you carry on"}
      description="Please read and accept the terms to keep using VoucherFlow."
    >
      <label className="flex items-start gap-2.5 text-sm">
        <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(!!v)} className="mt-0.5" data-testid="checkbox-accept-terms" />
        <span>
          I agree to the <Link href="/terms" className="text-primary underline">terms of service</Link> and{" "}
          <Link href="/dpa" className="text-primary underline">data processing terms</Link>, and have read the{" "}
          <Link href="/privacy" className="text-primary underline">privacy notice</Link>.
        </span>
      </label>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={!agreed || saving} onClick={accept} data-testid="button-accept-terms">Continue</Button>
        <Button variant="ghost" onClick={() => logout()}>Sign out</Button>
      </div>
    </AuthLayout>
  );
}

/** Shown to someone who belongs to no organisation (e.g. their only one was closed). */
function NoAccount() {
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest("POST", "/api/accounts", { name });
      await queryClient.invalidateQueries();
    } catch (err) {
      toast({ title: "Could not create the organisation", description: clean(err), variant: "destructive" });
      setSaving(false);
    }
  };
  return (
    <AuthLayout title="Set up your organisation" description={`Signed in as ${user?.email}. You are not part of any organisation yet.`}>
      {user?.pendingInvitation && (
        <Button asChild className="w-full"><Link href={`/invite/${user.pendingInvitation}`}>Accept my invitation</Link></Button>
      )}
      <form onSubmit={create} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="org-name">{user?.pendingInvitation ? "Or start your own organisation" : "Organisation name"}</Label>
          <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={200} placeholder="e.g. Kehilla Charitable Trust" data-testid="input-new-org" />
        </div>
        <Button type="submit" variant={user?.pendingInvitation ? "outline" : "default"} className="w-full" disabled={saving}>Create organisation</Button>
      </form>
      <p className="text-sm text-muted-foreground">Expecting to join a team? Ask them to send you an invitation link. <button className="text-primary underline" onClick={() => logout()}>Sign out</button></p>
    </AuthLayout>
  );
}

/** Wraps the signed-in app: terms first, then an organisation, then the app. */
export function AccountGates({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (user.termsVersion !== TERMS_VERSION) return <AcceptTerms />;
  if (!user.accounts?.length) return <NoAccount />;
  return <>{children}</>;
}
