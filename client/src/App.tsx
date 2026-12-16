import { lazy, Suspense, useEffect, useState } from "react";
import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/app-sidebar";
import { AccountGates } from "@/components/account-gates";
import { CommandPalette, KeyHint, ShortcutsDialog } from "@/components/command-palette";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAuth } from "@/hooks/use-auth";
import { useHotkeys } from "@/lib/use-hotkeys";
import { LISTS, ORGANISATION, QUICK_ACTIONS, WORKFLOW } from "@/lib/navigation";
import { Loader as Loader2 } from "lucide-react";
import NotFound from "@/pages/not-found";
import Login from "@/pages/login";
import Register from "@/pages/register";
import Landing from "@/pages/landing";
import Invite from "@/pages/invite";
import { CookiesPage, DpaPage, PrivacyPage, TermsPage } from "@/pages/legal";
import { ForgotPassword, ResetPassword } from "@/pages/forgot-password";
// App pages load on demand so the landing page, sign-in and first paint stay small.
const Dashboard = lazy(() => import("@/pages/dashboard"));
const Vouchers = lazy(() => import("@/pages/vouchers"));
const Batches = lazy(() => import("@/pages/batches"));
const Deposits = lazy(() => import("@/pages/deposits"));
const Companies = lazy(() => import("@/pages/settings/companies"));
const Names = lazy(() => import("@/pages/settings/names"));
const References = lazy(() => import("@/pages/settings/references"));
const Banks = lazy(() => import("@/pages/settings/banks"));
const BusinessSettings = lazy(() => import("@/pages/settings/business"));
const Activity = lazy(() => import("@/pages/settings/activity"));
const YourData = lazy(() => import("@/pages/settings/data"));
const Users = lazy(() => import("@/pages/users"));
const Reports = lazy(() => import("@/pages/reports"));

function Redirect({ to }: { to: string }) {
  const [, setLocation] = useLocation();

  useEffect(() => {
    setLocation(to, { replace: true });
  }, [setLocation, to]);

  return null;
}

/** Signed-out visit to an app page: sign in first, then come back to it. */
function RedirectToLogin() {
  const next = `${window.location.pathname}${window.location.search}`;
  return <Redirect to={`/login?next=${encodeURIComponent(next)}`} />;
}

/** Pages anyone can open, signed in or not. */
const PUBLIC_PAGES: Record<string, () => JSX.Element> = {
  "/privacy": PrivacyPage,
  "/terms": TermsPage,
  "/dpa": DpaPage,
  "/cookies": CookiesPage,
};

function Router() {
  return (
    <Switch>
      <Route path="/"><Redirect to="/dashboard" /></Route>
      <Route path="/login"><Redirect to="/dashboard" /></Route>
      <Route path="/register"><Redirect to="/dashboard" /></Route>
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/vouchers" component={Vouchers} />
      <Route path="/batches" component={Batches} />
      <Route path="/deposits" component={Deposits} />
      <Route path="/settings/companies" component={Companies} />
      <Route path="/settings/names" component={Names} />
      <Route path="/settings/references" component={References} />
      <Route path="/settings/banks" component={Banks} />
      <Route path="/settings/business" component={BusinessSettings} />
      <Route path="/settings/users" component={Users} />
      <Route path="/settings/activity" component={Activity} />
      <Route path="/settings/data" component={YourData} />
      <Route path="/reports" component={Reports} />
      <Route component={NotFound} />
    </Switch>
  );
}

function PublicRouter() {
  return (
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/login" component={Login} />
      <Route path="/register" component={Register} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route path="/reset-password" component={ResetPassword} />
      <Route component={RedirectToLogin} />
    </Switch>
  );
}

function AuthenticatedApp() {
  const [, setLocation] = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Every page and action has a key; see lib/navigation.ts.
  const bindings: Record<string, () => void> = {
    "mod+k": () => setPaletteOpen((open) => !open),
    "/": () => setPaletteOpen(true),
    "?": () => setShortcutsOpen(true),
  };
  for (const item of [...WORKFLOW, ...LISTS, ...ORGANISATION]) if (item.keys) bindings[item.keys] = () => setLocation(item.url);
  for (const action of QUICK_ACTIONS) if (action.keys) bindings[action.keys] = () => setLocation(action.url);
  useHotkeys(bindings);

  const style = {
    "--sidebar-width": "15rem",
    "--sidebar-width-icon": "3rem",
  };

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar onShowShortcuts={() => setShortcutsOpen(true)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 flex h-12 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-8 w-full max-w-md items-center gap-2 rounded-md border bg-card px-3 text-sm text-muted-foreground shadow-2xs hover:bg-muted/50"
              data-testid="button-open-command"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="flex-1 truncate text-left">Search or jump to…</span>
              <KeyHint keys="mod+k" className="hidden sm:inline-flex" />
            </button>
            <div className="ml-auto flex items-center gap-1">
              <Button size="sm" className="h-8" onClick={() => setLocation("/vouchers?do=new")} data-testid="button-new-voucher">
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">New voucher</span>
                <kbd className="kbd ml-1 hidden border-white/30 bg-white/15 text-primary-foreground sm:inline-flex">N</kbd>
              </Button>
              <ThemeToggle />
            </div>
          </header>
          <main className="flex-1 overflow-auto px-4 py-5 sm:px-6">
            <div className="mx-auto max-w-[1400px]">
              <Suspense
                fallback={
                  <div className="flex justify-center py-24">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                }
              >
                <Router />
              </Suspense>
            </div>
          </main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </SidebarProvider>
  );
}

function AppContent() {
  const { isLoading, isAuthenticated } = useAuth();
  const [location] = useLocation();

  const PublicPage = PUBLIC_PAGES[location];
  if (PublicPage) return <PublicPage />;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Invitation links work signed in or out.
  if (location.startsWith("/invite/")) return <Invite />;

  if (!isAuthenticated) {
    return <PublicRouter />;
  }

  // The password-reset link signs the user in; show the reset form, not the app.
  if (location === "/reset-password") {
    return <ResetPassword />;
  }

  return (
    <AccountGates>
      <AuthenticatedApp />
    </AccountGates>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="light" storageKey="voucherflow-theme">
        <TooltipProvider>
          <AppContent />
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
