import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";

/** /invite/:token — join an organisation from an invitation link. */
export default function Invite() {
  const [, params] = useRoute("/invite/:token");
  const token = params?.token || "";
  const { isAuthenticated, user, logout } = useAuth();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "joining" | "joined" | "failed">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!isAuthenticated || state !== "idle") return;
    setState("joining");
    apiRequest("POST", "/api/invitations/accept", { token })
      .then(async () => {
        setState("joined");
        await queryClient.invalidateQueries();
        setTimeout(() => setLocation("/dashboard"), 900);
      })
      .catch((err: Error) => {
        setState("failed");
        setMessage(err.message.replace(/^\d+: /, ""));
      });
  }, [isAuthenticated, state, token, queryClient, setLocation]);

  if (!isAuthenticated) {
    return (
      <AuthLayout title="You've been invited" description="Someone has invited you to their organisation on VoucherFlow.">
        <div className="space-y-3">
          <Button asChild className="w-full" data-testid="button-invite-register"><Link href={`/register?invite=${token}`}>Create a login and join</Link></Button>
          <Button asChild variant="outline" className="w-full" data-testid="button-invite-login"><Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>I already have a login</Link></Button>
        </div>
        <p className="text-sm text-muted-foreground">Use the email address the invitation was sent to.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Joining your team" description={`Signed in as ${user?.email}`}>
      {state === "failed" ? (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm" role="alert">
            <XCircle className="h-5 w-5 flex-none text-destructive" />
            <p>{message || "This invitation could not be used."}</p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" className="flex-1"><Link href="/dashboard">Go to the app</Link></Button>
            <Button variant="ghost" className="flex-1" onClick={() => logout()}>Sign out</Button>
          </div>
        </div>
      ) : state === "joined" ? (
        <p className="flex items-center gap-2 text-sm" role="status"><CheckCircle2 className="h-5 w-5 text-emerald-600" /> You're in. Taking you there…</p>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" /> Accepting the invitation…</p>
      )}
    </AuthLayout>
  );
}
