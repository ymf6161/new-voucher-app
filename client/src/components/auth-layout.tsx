import { Link } from "wouter";
import { Inbox, Landmark, Send } from "lucide-react";
import { LogoMark } from "@/components/logo-mark";

const STEPS = [
  { icon: Inbox, title: "Receive", text: "vouchers at keyboard speed, one at a time or a whole stack." },
  { icon: Send, title: "Post", text: "them in batches to a voucher company or a voucher processor, with a remittance PDF." },
  { icon: Landmark, title: "Bank", text: "the money, split part-payments and explain every difference." },
];

/** Split-screen frame shared by sign in, sign up and password reset. */
export function AuthLayout({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-wrap bg-background">
      <section className="flex min-w-0 flex-[1_1_440px] flex-col justify-between gap-12 bg-[hsl(224_32%_14%)] px-8 py-10 text-[hsl(40_20%_92%)] sm:px-14 sm:py-12">
        <Link href="/" className="flex items-center gap-2.5">
          <LogoMark className="h-8 w-8" />
          <span className="text-lg font-semibold tracking-tight">VoucherFlow</span>
        </Link>
        <div className="max-w-md">
          <h1 className="mb-4 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Charity vouchers, from the door to the bank.</h1>
          <ol className="mt-8 space-y-4">
            {STEPS.map((step) => (
              <li key={step.title} className="flex items-start gap-3">
                <span className="flex h-8 w-8 flex-none items-center justify-center rounded-md bg-white/10"><step.icon className="h-4 w-4" /></span>
                <span className="pt-1 text-[hsl(40_12%_75%)]"><strong className="text-white">{step.title}</strong> {step.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[hsl(40_8%_62%)]" aria-label="Legal">
          <Link href="/privacy" className="hover:text-white">Privacy</Link>
          <Link href="/terms" className="hover:text-white">Terms</Link>
          <Link href="/cookies" className="hover:text-white">Cookies</Link>
        </nav>
      </section>
      <main className="flex min-w-0 flex-[1_1_420px] items-center justify-center bg-card px-6 py-12">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
            <p className="mt-1 text-muted-foreground">{description}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
