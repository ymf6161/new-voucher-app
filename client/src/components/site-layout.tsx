import { useEffect, useState } from "react";
import { Link } from "wouter";
import { LogoMark } from "@/components/logo-mark";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { LEGAL } from "@/legal/company";

const NOTICE_KEY = "voucherflow-storage-notice";

/**
 * One-time notice. VoucherFlow only uses storage that is strictly necessary
 * (staying signed in) or that remembers a choice you made (theme, sidebar),
 * so no consent banner is needed under PECR, but people should be told.
 */
export function StorageNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(!localStorage.getItem(NOTICE_KEY));
    } catch {
      setShow(false);
    }
  }, []);
  if (!show) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(NOTICE_KEY, "1");
    } catch {}
    setShow(false);
  };
  return (
    <div role="region" aria-label="Storage notice" className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm shadow-lg">
      <p className="min-w-0 flex-1">
        We only store what keeps you signed in and remembers your display choices. No tracking, no adverts.{" "}
        <Link href="/cookies" className="text-primary underline">Details</Link>
      </p>
      <Button size="sm" onClick={dismiss} data-testid="button-dismiss-notice">OK</Button>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted-foreground">
        <p>© {new Date().getFullYear()} {LEGAL.companyName}</p>
        <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Legal">
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
          <Link href="/dpa" className="hover:text-foreground">Data processing</Link>
          <Link href="/cookies" className="hover:text-foreground">Cookies</Link>
          <a href={`mailto:${LEGAL.supportEmail}`} className="hover:text-foreground">Contact</a>
        </nav>
      </div>
    </footer>
  );
}

/** Frame for the public pages: landing page and legal pages. */
export function SiteLayout({ children, signedIn = false }: { children: React.ReactNode; signedIn?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoMark className="h-7 w-7" />
            <span className="text-[15px] font-semibold tracking-tight">VoucherFlow</span>
          </Link>
          <nav className="flex items-center gap-1" aria-label="Main">
            <ThemeToggle />
            {signedIn ? (
              <Button asChild size="sm"><Link href="/dashboard">Open the app</Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm"><Link href="/login" data-testid="link-sign-in">Sign in</Link></Button>
                <Button asChild size="sm"><Link href="/register" data-testid="link-get-started">Get started</Link></Button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter />
      <StorageNotice />
    </div>
  );
}
