import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";
import { TERMS_VERSION } from "@/legal/company";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout } from "@/components/auth-layout";
import { useToast } from "@/hooks/use-toast";

/** Invitation token when signing up from an invitation link (/register?invite=...). */
function inviteFromUrl(): string | null {
  const token = new URLSearchParams(window.location.search).get("invite");
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export default function Register() {
  const invite = inviteFromUrl();
  const [organisation, setOrganisation] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      toast({ title: "Password too short", description: `Use at least ${MIN_PASSWORD_LENGTH} characters.`, variant: "destructive" });
      return;
    }
    if (!agreed) {
      toast({ title: "Please accept the terms", description: "Tick the box to agree to the terms and privacy notice.", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { terms_version: TERMS_VERSION, ...(invite ? { invitation: invite } : { organisation: organisation.trim() }) },
          emailRedirectTo: `${window.location.origin}${invite ? `/invite/${invite}` : "/login"}`,
        },
      });
      if (error) throw error;

      if (!data.session) {
        setSentTo(email);
      } else {
        await queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
        setLocation(invite ? `/invite/${invite}` : "/dashboard");
      }
    } catch (err: any) {
      toast({ title: "Could not create the account", description: err?.message || "Please try again.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" description={`We've sent a link to ${sentTo}.`}>
        <div className="flex gap-3 rounded-md border bg-muted/50 p-4 text-sm">
          <MailCheck className="h-5 w-5 flex-none text-primary" />
          <p>Open the link in that email to confirm your address, then sign in. It can take a minute to arrive; check your spam folder too.</p>
        </div>
        <Button asChild variant="outline" className="w-full"><Link href="/login">Go to sign in</Link></Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={invite ? "Join your team" : "Create your account"}
      description={invite ? "Create a login to accept the invitation. Use the email address it was sent to." : "Free during early access. Takes a minute."}
    >
      <form onSubmit={handleRegister} className="space-y-4">
        {!invite && (
          <div className="space-y-1.5">
            <Label htmlFor="organisation">Organisation name</Label>
            <Input id="organisation" autoComplete="organization" autoFocus placeholder="e.g. Kehilla Charitable Trust" value={organisation} onChange={(e) => setOrganisation(e.target.value)} required maxLength={200} data-testid="input-organisation" />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="email">Work email</Label>
          <Input id="email" type="email" autoComplete="email" autoFocus={!!invite} placeholder="you@organisation.org" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="input-email" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={MIN_PASSWORD_LENGTH} aria-describedby="password-hint" data-testid="input-password" />
          <p id="password-hint" className="text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters. A few unrelated words works well.</p>
        </div>
        <label className="flex items-start gap-2.5 text-sm">
          <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(!!v)} className="mt-0.5" data-testid="checkbox-terms" />
          <span>
            I agree to the <Link href="/terms" className="text-primary underline">terms of service</Link> and{" "}
            <Link href="/dpa" className="text-primary underline">data processing terms</Link> for my organisation, and have read the{" "}
            <Link href="/privacy" className="text-primary underline">privacy notice</Link>.
          </span>
        </label>
        <Button type="submit" className="w-full" disabled={loading} data-testid="button-register">
          {loading ? "Creating account…" : invite ? "Create login and join" : "Create account"}
        </Button>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={invite ? `/login?next=${encodeURIComponent(`/invite/${invite}`)}` : "/login"} className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
