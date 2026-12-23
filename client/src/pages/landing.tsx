import { Link } from "wouter";
import { ArrowRight, Check, FileText, Inbox, Keyboard, Landmark, Lock, Send, Users, FileBarChart2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteLayout } from "@/components/site-layout";
import { LEGAL } from "@/legal/company";

const STEPS = [
  { icon: Inbox, title: "Receive", text: "Type vouchers in as fast as you can read them. Tab, Enter, next. A stack of fifty takes minutes, not an afternoon.", tone: "text-amber-600 bg-amber-500/10" },
  { icon: Send, title: "Post", text: "Batch them to a voucher company, or to a voucher processor that pays you and claims from several companies. The remittance PDF writes itself.", tone: "text-primary bg-primary/10" },
  { icon: Landmark, title: "Bank", text: "Tick what arrived, split a line if only part was paid, note the bank fee. Reconciled, with the difference explained.", tone: "text-emerald-600 bg-emerald-500/10" },
  { icon: FileBarChart2, title: "Report", text: "Every voucher from any angle: by donor, reference, company, batch or deposit. PDF and Excel in one click.", tone: "text-violet-600 bg-violet-500/10" },
];

const FEATURES = [
  { icon: Keyboard, title: "Built for the keyboard", text: "Every screen, every action, a shortcut. Press Ctrl K and type what you want." },
  { icon: FileText, title: "Remittances and statements", text: "Branded PDFs with your logo and charity number, ready to send." },
  { icon: Users, title: "Your whole team", text: "Invite colleagues as admins or users. Users can record and post; only admins touch bank details." },
  { icon: Lock, title: "Safe by design", text: "Each organisation's data is walled off inside the database. Posted and banked records can't be altered, and every change is logged." },
];

const FAQ = [
  { q: "Who is VoucherFlow for?", a: "Charities, shuls, schools and organisations in the UK that receive charity vouchers (Achisomoch, Tzedaka and the like) and need to track them from the door to the bank." },
  { q: "Can I bring my existing records?", a: "Yes. Paste or upload a spreadsheet and VoucherFlow imports the vouchers, creating the companies and names as it goes." },
  { q: "Where is my data kept?", a: `In ${LEGAL.dataLocation}, encrypted. You can download all of it at any time, and it stays yours.` },
  { q: "What does it cost?", a: `VoucherFlow is ${LEGAL.pricing}. We'll give you at least 30 days' notice before that changes.` },
];

function Pipeline() {
  const cells = [
    { label: "On hand", value: "£2,621.00", sub: "73 vouchers", dot: "bg-amber-500" },
    { label: "Posted, awaiting payment", value: "£1,820.00", sub: "3 batches", dot: "bg-primary" },
    { label: "Banked this month", value: "£4,312.50", sub: "reconciled", dot: "bg-emerald-500" },
  ];
  return (
    <div className="rounded-xl border bg-card p-4 shadow-lg sm:p-5" aria-hidden>
      <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground">
        <span>Today</span>
        <span className="flex items-center gap-1"><kbd className="kbd">Ctrl</kbd><kbd className="kbd">K</kbd></span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {cells.map((c, i) => (
          <div key={c.label} className="relative rounded-lg border bg-background p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><span className={`h-2 w-2 rounded-full ${c.dot}`} />{c.label}</div>
            <div className="num mt-2 text-xl font-semibold">{c.value}</div>
            <div className="text-xs text-muted-foreground">{c.sub}</div>
            {i < 2 && <ArrowRight className="absolute -right-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-muted-foreground sm:block" />}
          </div>
        ))}
      </div>
      <div className="mt-4 overflow-hidden rounded-lg border">
        {[["40427", "Mr D Cohen", "Achisomoch", "£18.00"], ["40428", "Mrs R Levy", "Tzedaka Fund", "£36.00"], ["40429", "Golders Green Shul", "Achisomoch", "£100.00"]].map((r, i) => (
          <div key={r[0]} className={`grid grid-cols-[4rem_1fr_1fr_5rem] items-center gap-2 px-3 py-2 text-xs ${i ? "border-t" : ""} ${i === 2 ? "bg-accent/60" : ""}`}>
            <span className="num text-muted-foreground">{r[0]}</span><span className="truncate">{r[1]}</span><span className="truncate text-muted-foreground">{r[2]}</span><span className="num text-right font-medium">{r[3]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <SiteLayout>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Now in early access
          </p>
          <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">Charity vouchers, from the door to the bank.</h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">
            VoucherFlow records every voucher you receive, posts them to the voucher companies, reconciles what comes back, and shows you exactly where every pound is.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/register" data-testid="hero-get-started">Start free <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/login">Sign in</Link></Button>
          </div>
          <ul className="mt-8 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            {["No card needed", "Your whole team included", "Download all your data any time", `Hosted in ${LEGAL.dataLocation.replace("the ", "")}`].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-600" />{t}</li>
            ))}
          </ul>
        </div>
        <Pipeline />
      </section>

      <section className="border-y bg-card/50">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">Four steps. One place.</h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">The way vouchers really move through an office, without the spreadsheet.</p>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-lg border bg-background p-5">
                <div className={`mb-4 flex h-9 w-9 items-center justify-center rounded-md ${s.tone}`}><s.icon className="h-5 w-5" /></div>
                <h3 className="font-semibold"><span className="num mr-2 text-muted-foreground">{i + 1}</span>{s.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-2">
        {FEATURES.map((f) => (
          <div key={f.title} className="flex gap-4">
            <div className="flex h-10 w-10 flex-none items-center justify-center rounded-md border bg-card"><f.icon className="h-5 w-5 text-primary" /></div>
            <div>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-1 text-muted-foreground">{f.text}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="border-t bg-card/50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Questions</h2>
            <p className="mt-2 text-muted-foreground">Anything else: <a className="text-primary underline" href={`mailto:${LEGAL.supportEmail}`}>{LEGAL.supportEmail}</a></p>
          </div>
          <dl className="divide-y rounded-lg border bg-background">
            {FAQ.map((f) => (
              <div key={f.q} className="p-5">
                <dt className="font-medium">{f.q}</dt>
                <dd className="mt-1 text-muted-foreground">{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 text-center">
        <h2 className="text-3xl font-semibold tracking-tight">Your next stack of vouchers, done in minutes.</h2>
        <Button asChild size="lg" className="mt-6"><Link href="/register">Create your free account <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
      </section>
    </SiteLayout>
  );
}
