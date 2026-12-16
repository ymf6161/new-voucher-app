import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Crown, Mail, Shield, Trash2, UserPlus, User as UserIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { formatDate } from "@/lib/format";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import type { User } from "@shared/schema";

const ROLES = [
  { value: "owner", label: "Owner", icon: Crown, text: "Everything, including the team and closing the account" },
  { value: "admin", label: "Admin", icon: Shield, text: "Everything except the team's roles; can invite users" },
  { value: "user", label: "User", icon: UserIcon, text: "Record, post and bank vouchers; can't change bank details" },
] as const;

interface Invitation {
  id: string;
  email: string;
  role: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
}

const clean = (err: unknown) => (err instanceof Error ? err.message.replace(/^\d+: /, "") : String(err));

export default function Users() {
  const { toast } = useToast();
  const { user: me, currentAccount } = useAuth();
  const isOwner = currentAccount?.role === "owner";
  const isAdmin = isOwner || currentAccount?.role === "admin";
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"user" | "admin">("user");
  const [link, setLink] = useState<string | null>(null);

  const { data: members = [], isLoading } = useQuery<User[]>({ queryKey: ["/api/users"] });
  const { data: invitations = [] } = useQuery<Invitation[]>({ queryKey: ["/api/invitations"], enabled: isAdmin });
  const pending = invitations.filter((i) => !i.acceptedAt && !i.revokedAt && new Date(i.expiresAt) > new Date());

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/users"] });
    queryClient.invalidateQueries({ queryKey: ["/api/invitations"] });
  };
  const onError = (title: string) => (err: unknown) => toast({ title, description: clean(err), variant: "destructive" });

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => apiRequest("PATCH", `/api/users/${id}/role`, { role }),
    onSuccess: () => { refresh(); queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] }); toast({ title: "Role updated" }); },
    onError: onError("Could not change role"),
  });
  const removeMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/users/${id}`),
    onSuccess: () => { refresh(); toast({ title: "Removed from the team" }); },
    onError: onError("Could not remove"),
  });
  const inviteMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/invitations", { email, role })).json() as Promise<{ token: string }>,
    onSuccess: ({ token }) => { setLink(`${window.location.origin}/invite/${token}`); refresh(); },
    onError: onError("Could not invite"),
  });
  const revokeMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/invitations/${id}`),
    onSuccess: () => { refresh(); toast({ title: "Invitation withdrawn" }); },
    onError: onError("Could not withdraw"),
  });

  const closeInvite = () => { setInviteOpen(false); setEmail(""); setRole("user"); setLink(null); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link!); toast({ title: "Link copied" }); } catch { toast({ title: "Copy the link by hand", variant: "destructive" }); }
  };
  const mailto = link
    ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Join ${currentAccount?.name} on VoucherFlow`)}&body=${encodeURIComponent(`Hello,\n\nI've invited you to ${currentAccount?.name} on VoucherFlow. Open this link to join (it works once, for 7 days):\n\n${link}\n`)}`
    : "#";

  const nameOf = (u: User) => (u.firstName || u.lastName ? `${u.firstName || ""} ${u.lastName || ""}`.trim() : u.email || "Unknown");

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader title="Team" description={isOwner ? "Who can use this account, and what they can do." : "Who can use this account. Only owners change roles."}>
        {isAdmin && <Button onClick={() => setInviteOpen(true)} data-testid="button-invite"><UserPlus className="mr-1.5 h-4 w-4" /> Invite someone</Button>}
      </PageHeader>

      <Card>
        <CardContent className="divide-y p-0">
          {isLoading && <p className="p-5 text-sm text-muted-foreground">Loading…</p>}
          {members.map((u) => {
            const r = ROLES.find((x) => x.value === u.role) || ROLES[2];
            const isMe = u.id === me?.id;
            return (
              <div key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3" data-testid={`user-row-${u.id}`}>
                <div className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{nameOf(u).slice(0, 1).toUpperCase()}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{nameOf(u)} {isMe && <span className="text-xs font-normal text-muted-foreground">(you)</span>}</p>
                  <p className="truncate text-sm text-muted-foreground">{u.email}</p>
                </div>
                {isOwner ? (
                  <Select value={u.role} onValueChange={(value) => roleMutation.mutate({ id: u.id, role: value })} disabled={roleMutation.isPending}>
                    <SelectTrigger className="h-8 w-32" data-testid={`select-role-${u.id}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ROLES.map(({ value, label, icon: Icon }) => (
                        <SelectItem key={value} value={value}><span className="flex items-center gap-2"><Icon className="h-3.5 w-3.5" />{label}</span></SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Badge variant={r.value === "user" ? "secondary" : "default"} data-testid={`badge-role-${u.id}`}><r.icon className="mr-1 h-3 w-3" />{r.label}</Badge>
                )}
                {isOwner && !isMe && (
                  <Button variant="ghost" size="icon" className="h-8 w-8" title={`Remove ${nameOf(u)}`} onClick={() => removeMutation.mutate(u.id)} data-testid={`button-remove-${u.id}`}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {isAdmin && pending.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Waiting to join</CardTitle></CardHeader>
          <CardContent className="divide-y p-0">
            {pending.map((i) => (
              <div key={i.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <span className="flex-1 truncate">{i.email}</span>
                <span className="capitalize text-muted-foreground">{i.role}</span>
                <span className="text-muted-foreground">until {formatDate(i.expiresAt)}</span>
                <Button variant="ghost" size="sm" onClick={() => revokeMutation.mutate(i.id)}>Withdraw</Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="grid gap-3 pt-5 text-sm sm:grid-cols-3">
          {ROLES.map((r) => (
            <div key={r.value}>
              <p className="flex items-center gap-1.5 font-medium"><r.icon className="h-3.5 w-3.5" />{r.label}</p>
              <p className="mt-0.5 text-muted-foreground">{r.text}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={inviteOpen} onOpenChange={(o) => (o ? setInviteOpen(true) : closeInvite())}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{link ? "Send this link" : "Invite someone"}</DialogTitle>
            <DialogDescription>
              {link ? `Send it to ${email}. It works once, for 7 days, and only for that email address.` : `They'll join ${currentAccount?.name}.`}
            </DialogDescription>
          </DialogHeader>
          {link ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" data-testid="input-invite-link" />
                <Button variant="outline" size="icon" onClick={copy} title="Copy link"><Copy className="h-4 w-4" /></Button>
              </div>
              <p className="text-xs text-muted-foreground">For security we don't show this link again. If it's lost, send a new invitation.</p>
              <DialogFooter>
                <Button variant="outline" asChild><a href={mailto}><Mail className="mr-1.5 h-4 w-4" />Open in email</a></Button>
                <Button onClick={closeInvite}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); inviteMutation.mutate(); }}>
              <div className="space-y-1.5">
                <Label htmlFor="invite-email">Email address</Label>
                <Input id="invite-email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@organisation.org" data-testid="input-invite-email" />
              </div>
              <div className="space-y-1.5">
                <Label>Role</Label>
                <Select value={role} onValueChange={(v) => setRole(v as "user" | "admin")}>
                  <SelectTrigger data-testid="select-invite-role"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">User</SelectItem>
                    {isOwner && <SelectItem value="admin">Admin</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={closeInvite}>Cancel</Button>
                <Button type="submit" disabled={inviteMutation.isPending} data-testid="button-create-invite">Create invitation link</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
