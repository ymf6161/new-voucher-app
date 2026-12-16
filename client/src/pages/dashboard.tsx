import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowRight, Check, Inbox, Landmark, Send, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { KeyHint } from "@/components/command-palette";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { formatCurrency, formatDate, batchSentTo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Bank, CompanySettings, DashboardStats, StatsBucket, User } from "@shared/schema";

const qty = (b?: StatsBucket) => `${(b?.quantity ?? 0).toLocaleString("en-GB")} voucher${b?.quantity === 1 ? "" : "s"}`;

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** First-run checklist: shown until every step is done or it is dismissed. */
function GettingStarted({ stats }: { stats: DashboardStats }) {
  const { currentAccount } = useAuth();
  const key = `voucherflow-onboarding-hidden-${currentAccount?.id}`;
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(key) === "1"; } catch { return false; }
  });
  const { data: settings } = useQuery<CompanySettings | null>({ queryKey: ["/api/settings"] });
  const { data: banks = [] } = useQuery<Bank[]>({ queryKey: ["/api/banks"] });
  const { data: members = [] } = useQuery<User[]>({ queryKey: ["/api/users"] });

  const total = (s: keyof DashboardStats["byStatus"]) => stats.byStatus[s].quantity;
  const steps = [
    { done: !!(settings?.address || settings?.charityNumber), title: "Add your business details", text: "They print on remittances.", href: "/settings/business" },
    { done: banks.length > 0, title: "Add the bank account money is paid into", href: "/settings/banks" },
    { done: total("unposted") + total("posted") + total("deposited") > 0, title: "Record your first vouchers", text: "Press N for one, E for a whole stack.", href: "/vouchers?do=batch" },
    { done: total("posted") + total("deposited") > 0, title: "Post them in a batch", href: "/batches?do=new" },
    { done: total("deposited") > 0, title: "Record the deposit when the money arrives", href: "/deposits?do=new" },
    { done: members.length > 1, title: "Invite your team", text: "Optional.", href: "/settings/users" },
  ];
  const done = steps.filter((x) => x.done).length;
  if (hidden || done === steps.length) return null;

  return (
    <Card data-testid="getting-started">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <div>
          <CardTitle className="text-base">Getting started</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{done} of {steps.length} done</p>
        </div>
        <Button variant="ghost" size="icon" className="h-8 w-8" title="Hide" onClick={() => { try { localStorage.setItem(key, "1"); } catch {} setHidden(true); }}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
        <ol className="grid gap-1 sm:grid-cols-2">
          {steps.map((step) => (
            <li key={step.title}>
              <Link href={step.href} className={cn("flex items-start gap-3 rounded-md p-2 text-sm hover:bg-muted/60", step.done && "text-muted-foreground")}>
                <span className={cn("mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full border", step.done && "border-primary bg-primary text-primary-foreground")}>
                  {step.done && <Check className="h-3 w-3" />}
                </span>
                <span>
                  <span className={cn("font-medium", step.done && "line-through")}>{step.title}</span>
                  {step.text && !step.done && <span className="block text-xs text-muted-foreground">{step.text}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** The voucher journey with what to do next at each stage. */
function Journey({ stats }: { stats: DashboardStats }) {
  const stages = [
    { key: "unposted" as const, label: "On hand", hint: "Received, not posted", icon: Inbox, dot: "bg-[hsl(var(--status-unposted))]", action: { label: "Post vouchers", href: "/batches?do=new", keys: "p" } },
    { key: "posted" as const, label: "Awaiting payment", hint: "Posted, not banked", icon: Send, dot: "bg-[hsl(var(--status-posted))]", action: { label: "Record a deposit", href: "/deposits?do=new", keys: "d" } },
    { key: "deposited" as const, label: "Banked", hint: "All time", icon: Landmark, dot: "bg-[hsl(var(--status-deposited))]", action: { label: "Reports", href: "/reports", keys: "g o" } },
  ];
  return (
    <div className="grid gap-px overflow-hidden rounded-lg border bg-border md:grid-cols-3">
      {stages.map((stage, i) => {
        const bucket = stats.byStatus[stage.key];
        return (
          <div key={stage.key} className="relative flex flex-col gap-3 bg-card p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className={cn("h-2 w-2 rounded-full", stage.dot)} />
              <span className="font-medium text-foreground">{stage.label}</span>
              <span className="hidden lg:inline">· {stage.hint}</span>
            </div>
            <div>
              <p className="num text-3xl font-semibold tracking-tight" data-testid={`tile-${stage.key}`}>{formatCurrency(bucket.value)}</p>
              <p className="num text-sm text-muted-foreground">{qty(bucket)}</p>
            </div>
            <Link href={stage.action.href} className="mt-auto flex items-center justify-between rounded-md border px-3 py-1.5 text-sm hover:bg-muted/60">
              <span className="flex items-center gap-1.5">{stage.action.label} <ArrowRight className="h-3.5 w-3.5" /></span>
              <KeyHint keys={stage.action.keys} />
            </Link>
            {i < 2 && <span className="absolute -right-2.5 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border bg-card md:flex"><ArrowRight className="h-3 w-3 text-muted-foreground" /></span>}
          </div>
        );
      })}
    </div>
  );
}

export default function Dashboard() {
  const { user, currentAccount } = useAuth();
  const { data: stats, isLoading } = useQuery<DashboardStats>({ queryKey: ["/api/dashboard/stats"] });

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · {currentAccount?.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight" data-testid="text-page-title">{greeting()}{user?.firstName ? `, ${user.firstName}` : ""}</h1>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/vouchers?do=batch">Batch entry <KeyHint keys="e" className="ml-1" /></Link></Button>
        <Button asChild size="sm"><Link href="/vouchers?do=new">New voucher</Link></Button>
      </div>
    </div>
  );

  if (isLoading || !stats) {
    return (
      <div className="space-y-5">
        {header}
        <Skeleton className="h-44 rounded-lg" />
        <div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-64 rounded-lg" /><Skeleton className="h-64 rounded-lg" /></div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      <GettingStarted stats={stats} />
      <Journey stats={stats} />

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Recent vouchers</CardTitle>
            <Link href="/vouchers" className="text-sm text-primary hover:underline">All vouchers</Link>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            {!stats.recentVouchers?.length ? (
              <p className="px-6 py-8 text-center text-sm text-muted-foreground">Nothing yet. Press <kbd className="kbd">N</kbd> to record a voucher.</p>
            ) : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <tbody>
                  {stats.recentVouchers.map((v) => (
                    <tr key={v.id} className="border-t first:border-t-0" data-testid={`recent-voucher-${v.id}`}>
                      <td className="num whitespace-nowrap py-2 pl-6 pr-3 text-muted-foreground">{formatDate(v.dateReceived)}</td>
                      <td className="max-w-[12rem] truncate py-2 pr-3">{v.receivedFrom?.name || "—"}</td>
                      <td className="hidden max-w-[10rem] truncate py-2 pr-3 text-muted-foreground sm:table-cell">{v.voucherCompany?.name}</td>
                      <td className="num whitespace-nowrap py-2 pr-3 text-right font-medium">{formatCurrency((parseFloat(String(v.amount)) || 0) * (v.quantity || 0))}</td>
                      <td className="py-2 pr-6 text-right"><StatusBadge status={v.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Batches not sent yet</CardTitle>
            <Link href="/batches" className="text-sm text-primary hover:underline">All batches</Link>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            {!stats.pendingBatches?.length ? (
              <p className="px-6 py-8 text-center text-sm text-muted-foreground">No batches waiting to be sent.</p>
            ) : (
              <ul>
                {stats.pendingBatches.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 border-t px-6 py-2 text-sm first:border-t-0" data-testid={`pending-batch-${b.id}`}>
                    <span className="num text-muted-foreground">{b.reference}</span>
                    <span className="min-w-0 flex-1 truncate">{batchSentTo(b) || b.recipient?.name || b.voucherCompany?.name}</span>
                    <span className="num font-medium">{formatCurrency(b.amountSent)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Received in the last 6 months</CardTitle></CardHeader>
        <CardContent><MonthlyBars monthly={stats.monthly} /></CardContent>
      </Card>
    </div>
  );
}

function MonthlyBars({ monthly }: { monthly: DashboardStats["monthly"] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...monthly.map((m) => m.value), 0);
  const label = (month: string, style: "short" | "long") =>
    new Date(`${month}-01T00:00:00`).toLocaleDateString("en-GB", { month: style, year: style === "long" ? "numeric" : undefined });

  if (max === 0) return <p className="py-8 text-center text-sm text-muted-foreground">Nothing received in the last 6 months.</p>;
  return (
    <div>
      <div className="relative flex h-40 items-end gap-3 border-b" onMouseLeave={() => setActive(null)}>
        {monthly.map((m, i) => {
          const height = max ? Math.max((m.value / max) * 100, m.value ? 2 : 0) : 0;
          return (
            <button
              key={m.month}
              type="button"
              className="group relative flex h-full flex-1 items-end justify-center focus:outline-none"
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              aria-label={`${label(m.month, "long")}: ${formatCurrency(m.value)}, ${m.quantity} vouchers`}
            >
              <span
                className={cn(
                  "w-full max-w-12 rounded-t bg-primary/80 transition-opacity",
                  active !== null && active !== i && "opacity-40",
                )}
                style={{ height: `${height}%` }}
              />
              {active === i && (
                <span className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md border bg-popover px-2.5 py-1.5 text-left text-xs shadow-md">
                  <span className="block font-medium">{label(m.month, "long")}</span>
                  <span className="block">{formatCurrency(m.value)}</span>
                  <span className="block text-muted-foreground">{m.quantity} vouchers</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-3">
        {monthly.map((m) => (
          <span key={m.month} className="flex-1 text-center text-xs text-muted-foreground">{label(m.month, "short")}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Vouchers received per month</caption>
        <thead><tr><th>Month</th><th>Value</th><th>Vouchers</th></tr></thead>
        <tbody>
          {monthly.map((m) => (
            <tr key={m.month}><td>{label(m.month, "long")}</td><td>{formatCurrency(m.value)}</td><td>{m.quantity}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
