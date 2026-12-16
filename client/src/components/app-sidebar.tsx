import { useLocation, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Keyboard, LogOut } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { LogoMark } from "@/components/logo-mark";
import { Button } from "@/components/ui/button";
import { AccountSwitcher } from "@/components/account-switcher";
import { KeyHint } from "@/components/command-palette";
import { LISTS, ORGANISATION, WORKFLOW, type NavItem } from "@/lib/navigation";
import type { DashboardStats } from "@shared/schema";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";

function NavGroup({ label, items, counts }: { label: string; items: NavItem[]; counts?: Record<string, number | undefined> }) {
  const [location] = useLocation();
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarGroup className="py-1">
      <SidebarGroupLabel className="h-7 text-[11px] uppercase tracking-wide">{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {items.map((item) => {
            const count = counts?.[item.url];
            return (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton
                  asChild
                  isActive={location === item.url || location.startsWith(`${item.url}/`)}
                  className="h-8 data-[active=true]:bg-card data-[active=true]:font-medium data-[active=true]:shadow-xs"
                  data-testid={`nav-${item.title.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  <Link href={item.url} onClick={() => setOpenMobile(false)} title={item.description}>
                    <item.icon className="h-4 w-4" />
                    <span className="flex-1">{item.title}</span>
                    {count ? <span className="num rounded bg-sidebar-accent px-1.5 text-[11px] text-muted-foreground">{count}</span> : null}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AppSidebar({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const { user, currentAccount, logout } = useAuth();
  const isAdmin = currentAccount?.role === "owner" || currentAccount?.role === "admin";
  const { data: stats } = useQuery<DashboardStats>({ queryKey: ["/api/dashboard/stats"] });

  // What is waiting at each step: received vouchers to post, posted ones to bank.
  const counts = {
    "/batches": stats?.byStatus.unposted.quantity,
    "/deposits": stats?.byStatus.posted.quantity,
  };

  const displayName = user?.firstName || user?.lastName ? `${user?.firstName || ""} ${user?.lastName || ""}`.trim() : user?.email || "You";

  return (
    <Sidebar>
      <SidebarHeader className="gap-3 px-3 pb-2 pt-4">
        <Link href="/dashboard" className="flex items-center gap-2.5 px-1">
          <LogoMark className="h-7 w-7 flex-none" />
          <span className="text-[15px] font-semibold tracking-tight" data-testid="text-app-name">VoucherFlow</span>
        </Link>
        <AccountSwitcher />
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <NavGroup label="Workflow" items={WORKFLOW} counts={counts} />
        <NavGroup label="Lists" items={LISTS} />
        <NavGroup label="Organisation" items={ORGANISATION.filter((o) => !o.adminOnly || isAdmin)} />
      </SidebarContent>
      <SidebarFooter className="gap-2 border-t p-3">
        <button
          type="button"
          onClick={onShowShortcuts}
          className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-sidebar-accent"
          data-testid="button-shortcuts"
        >
          <span className="flex items-center gap-2"><Keyboard className="h-3.5 w-3.5" /> Keyboard shortcuts</span>
          <KeyHint keys="?" />
        </button>
        <div className="flex items-center gap-2 px-1">
          <div className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
            {displayName.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" data-testid="text-user-name">{displayName}</p>
            <p className="truncate text-[11px] capitalize text-muted-foreground">{currentAccount?.role || ""}</p>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Sign out" data-testid="button-logout" onClick={() => logout()}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
