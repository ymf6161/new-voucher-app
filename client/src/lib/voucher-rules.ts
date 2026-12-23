import type { Voucher } from "@shared/schema";

// Mirrors the database rule in vf_guard_voucher_writes (see
// supabase/migrations/20261223120000_agents_adjustments_direct_banking.sql).

/** Fields that can be changed on any voucher, even one that is posted or banked. */
const ALWAYS_EDITABLE_FIELDS = ["receivedFromId", "referenceId", "notes"] as const;

/** What to call a line recorded while banking, or "" for an ordinary received voucher. */
export function entryLabel(voucher: Pick<Voucher, "entryType" | "quantity">): string {
  if (voucher.entryType === "direct") return "Direct banking";
  if (voucher.entryType === "adjustment") return voucher.quantity < 0 ? "Missing" : "Extra";
  return "";
}

/**
 * Unposted, cancelled or completed vouchers outside any batch or deposit can be
 * fully edited or deleted. Lines recorded while banking never can.
 */
export function isVoucherFullyEditable(voucher: Pick<Voucher, "status" | "batchId" | "depositId" | "entryType">): boolean {
  return (voucher.entryType ?? "received") === "received" && ["unposted", "cancelled", "completed"].includes(voucher.status) && !voucher.batchId && !voucher.depositId;
}

/** True when a set of changed fields only touches the always-editable ones. */
export function onlyAlwaysEditable(fields: string[]): boolean {
  return fields.length > 0 && fields.every((f) => (ALWAYS_EDITABLE_FIELDS as readonly string[]).includes(f));
}
