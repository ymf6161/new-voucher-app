import { useEffect, useRef } from "react";

/**
 * Global keyboard shortcuts. Keys are single characters ("n", "?", "/") or
 * two-key sequences ("g r": press g, then r). "mod+k" means Ctrl+K, or Cmd+K
 * on a Mac. Shortcuts are ignored while typing in a field, except "mod+..."
 * ones.
 */
export function useHotkeys(bindings: Record<string, (event: KeyboardEvent) => void>, enabled = true) {
  const pending = useRef<{ key: string; at: number } | null>(null);
  const latest = useRef(bindings);
  latest.current = bindings;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

      if (mod && !event.altKey) {
        const fn = latest.current[`mod+${key}`];
        if (fn) {
          event.preventDefault();
          fn(event);
        }
        return;
      }
      if (typing || event.altKey || mod) return;
      // An open dialog owns the keyboard.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;

      const now = Date.now();
      if (pending.current && now - pending.current.at < 1200) {
        const fn = latest.current[`${pending.current.key} ${key}`];
        pending.current = null;
        if (fn) {
          event.preventDefault();
          fn(event);
          return;
        }
      }
      if (Object.keys(latest.current).some((k) => k.startsWith(`${key} `))) {
        pending.current = { key, at: now };
        return;
      }
      const fn = latest.current[event.key === "?" ? "?" : key];
      if (fn) {
        event.preventDefault();
        fn(event);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
