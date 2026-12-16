import { useEffect } from "react";
import { useSearch } from "wouter";

/**
 * Pages accept one-off actions in the URL, so the command palette and the
 * keyboard shortcuts can open a page's dialogs from anywhere:
 *   /vouchers?do=new        open the single-voucher form
 *   /vouchers?find=40427    search the voucher list
 * The parameters are removed again once handled.
 */
export type ActionHandlers = Partial<Record<"do" | "find", (value: string) => void>>;

export function useUrlActions(handlers: ActionHandlers) {
  const search = useSearch();
  useEffect(() => {
    const params = new URLSearchParams(search);
    let handled = false;
    for (const key of ["do", "find"] as const) {
      const value = params.get(key);
      if (value !== null && handlers[key]) {
        handlers[key]!(value);
        params.delete(key);
        handled = true;
      }
    }
    if (handled) {
      const query = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
    // handlers are recreated each render; the URL is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
}
