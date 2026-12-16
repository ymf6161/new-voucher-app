import { Command, defaultFilter } from "cmdk";
import { useLocation } from "wouter";
import { LogOut, Moon, Search, Sun } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { LISTS, ORGANISATION, OTHER_SHORTCUTS, QUICK_ACTIONS, WORKFLOW } from "@/lib/navigation";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Renders a shortcut like "g r" or "mod+k" as key caps. */
export function KeyHint({ keys, className = "" }: { keys: string; className?: string }) {
  const parts = keys.split(" ").flatMap((part, i) => {
    const caps = part.split("+").map((k) => (k === "mod" ? (isMac ? "⌘" : "Ctrl") : k.length === 1 ? k.toUpperCase() : k));
    return i === 0 ? caps : ["then", ...caps];
  });
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      {parts.map((p, i) => (p === "then" ? <span key={i} className="text-[10px] text-muted-foreground">then</span> : <kbd key={i} className="kbd">{p}</kbd>))}
    </span>
  );
}

const FIND_VALUE = "__find_in_vouchers__";

const itemClass =
  "flex cursor-pointer select-none items-center gap-3 rounded-md px-3 py-2 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground";
const groupClass =
  "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground";

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [, setLocation] = useLocation();
  const [query, setQuery] = useState("");
  const { theme, setTheme } = useTheme();
  const { currentAccount, logout } = useAuth();
  const isAdmin = currentAccount?.role === "owner" || currentAccount?.role === "admin";

  const go = (url: string) => {
    onOpenChange(false);
    setQuery("");
    setLocation(url);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setQuery(""); }}>
      <DialogContent className="top-[15%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">Search and commands</DialogTitle>
        <DialogDescription className="sr-only">Type to find a page, an action or a voucher number.</DialogDescription>
        <Command
          label="Search and commands"
          className="flex flex-col"
          loop
          // "Find in vouchers" always matches, but only as a fallback below real pages and actions.
          filter={(value, search, keywords) => (value === FIND_VALUE ? 0.001 : defaultFilter!(value, search, keywords))}
        >
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Type a page, an action, or a voucher number…"
              className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              data-testid="input-command"
            />
          </div>
          <Command.List className="max-h-[60vh] overflow-y-auto p-2">
            <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing matches.</Command.Empty>
            <Command.Group heading="Do" className={groupClass}>
              {QUICK_ACTIONS.map((a) => (
                <Command.Item key={a.title} value={a.title} onSelect={() => go(a.url)} className={itemClass}>
                  <a.icon className="h-4 w-4" />
                  <span className="flex-1">{a.title}</span>
                  {a.keys && <KeyHint keys={a.keys} />}
                </Command.Item>
              ))}
            </Command.Group>
            <Command.Group heading="Go to" className={groupClass}>
              {[...WORKFLOW, ...LISTS, ...ORGANISATION.filter((o) => !o.adminOnly || isAdmin)].map((n) => (
                <Command.Item key={n.url} value={`go ${n.title}`} onSelect={() => go(n.url)} className={itemClass}>
                  <n.icon className="h-4 w-4" />
                  <span className="flex-1">{n.title}</span>
                  {n.keys && <KeyHint keys={n.keys} />}
                </Command.Item>
              ))}
            </Command.Group>
            {query.trim() && (
              <Command.Group heading="Find" className={groupClass}>
                <Command.Item value={FIND_VALUE} onSelect={() => go(`/vouchers?find=${encodeURIComponent(query.trim())}`)} className={itemClass}>
                  <Search className="h-4 w-4" /> Find “{query.trim()}” in vouchers
                </Command.Item>
              </Command.Group>
            )}
            <Command.Group heading="App" className={groupClass}>
              <Command.Item value="switch theme dark light" onSelect={() => { setTheme(theme === "dark" ? "light" : "dark"); onOpenChange(false); }} className={itemClass}>
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} Switch to {theme === "dark" ? "light" : "dark"} theme
              </Command.Item>
              <Command.Item value="sign out log out" onSelect={() => { onOpenChange(false); logout(); }} className={itemClass}>
                <LogOut className="h-4 w-4" /> Sign out
              </Command.Item>
            </Command.Group>
          </Command.List>
          <div className="flex items-center gap-4 border-t px-3 py-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1"><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> move</span>
            <span className="flex items-center gap-1"><kbd className="kbd">Enter</kbd> open</span>
            <span className="flex items-center gap-1"><kbd className="kbd">Esc</kbd> close</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const rows = [
    ...QUICK_ACTIONS.filter((a) => a.keys).map((a) => ({ keys: a.keys!, title: a.title })),
    ...[...WORKFLOW, ...LISTS, ...ORGANISATION].filter((n) => n.keys).map((n) => ({ keys: n.keys!, title: `Go to ${n.title}` })),
    ...OTHER_SHORTCUTS,
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>Everything in VoucherFlow can be done without a mouse.</DialogDescription>
        <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm">
          {rows.map((r) => (
            <div key={`${r.keys}-${r.title}`} className="contents">
              <dt>{r.title}</dt>
              <dd className="text-right">{/^[a-z?/]( [a-z])?$|^mod\+/.test(r.keys) ? <KeyHint keys={r.keys} /> : <span className="text-xs text-muted-foreground">{r.keys}</span>}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
