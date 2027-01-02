import { BadgeColor } from "../components/ui/badge/Badge";

export type OrderStatus =
  | "pending" | "processing" | "on-hold" | "completed"
  | "cancelled" | "refunded" | "failed" | "checkout-draft"
  | "waiting-transfer" | "pending-payment-1" | "pending-payment-2"
  | "wait-verify-1" | "wait-verify-2" | "paid-1" | "paid-2"
  | string;

export interface OrderStatusDetail {
  color: BadgeColor;
  text: string;
}

export const STATUS_PROGRESS_COLOR: Record<BadgeColor, string> = {
  primary: "bg-brand-500",
  success: "bg-success-500",
  error:   "bg-error-500",
  warning: "bg-warning-500",
  info:    "bg-blue-light-500",
  light:   "bg-gray-400",
  dark:    "bg-gray-700",
  amber:   "bg-amber-500",
  emerald: "bg-emerald-500",
};

export const STATUS_PROGRESS: Record<string, number> = {
  "waiting-transfer": 5,
  "pending-payment-1": 15, "wait-verify-1": 25, "paid-1": 40,
  "pending-payment-2": 50, "wait-verify-2": 55, "paid-2": 60, "pending-refund": 80,
  "packed": 70, "wait-tracking": 75, "tracked": 91, "wait-shipping": 93, "shipped": 97, "completed": 100,
};

export const ORDER_STATUS_DETAILS: Record<string, OrderStatusDetail> = {
  "pending":             { color: "primary", text: "Pending payment" },
  "processing":          { color: "warning", text: "Processing" },
  "on-hold":             { color: "dark",    text: "On hold" },
  "completed":           { color: "success", text: "Completed" },
  "cancelled":           { color: "light",   text: "Cancelled" },
  "refunded":            { color: "light",   text: "Refunded" },
  "failed":              { color: "error",   text: "Failed" },
  "checkout-draft":      { color: "light",   text: "Draft" },
  "waiting-transfer":    { color: "warning", text: "Waiting Transfer" },
  "pending-payment-1":   { color: "amber",   text: "Pending payment 1" },
  "pending-payment-2":   { color: "warning", text: "Pending payment 2" },
  "wait-verify-1":       { color: "amber",   text: "Waiting for Verification 1" },
  "wait-verify-2":       { color: "warning", text: "Waiting for Verification 2" },
  "paid-1":              { color: "primary", text: "Paid 1" },
  "paid-2":              { color: "emerald", text: "Paid 2" },
  "pending-refund":      { color: "error",   text: "Pending Refund" },
  "packed":              { color: "success", text: "Packed" },
  "wait-tracking":       { color: "amber",   text: "Waiting for Tracking" },
  "tracked":             { color: "primary", text: "Tracked" },
  "wait-shipping":       { color: "info",    text: "Waiting for Shipping" },
  "shipped":             { color: "success", text: "Shipped" },
};

// Display groups (card "Status Order > จัดการ Status"): names shown to admins. Real WC status keys stay unchanged.
// Colors follow ADR rule 17: warning = needs action, light = draft/neutral, success = done, primary = RTS, amber = pre-order.
export const STATUS_DISPLAY_GROUPS: Record<string, OrderStatusDetail> = {
  "pending-payment":    { color: "warning", text: "Pending Payment" },
  "pending-cn-payment": { color: "warning", text: "Pending CN Payment" },
  "cn-paid":            { color: "amber",   text: "CN Paid" },
  "pending-th-invoice": { color: "light",   text: "Pending TH Invoice (Draft)" },
  "pending-th-payment": { color: "warning", text: "Pending TH Payment" },
  "ready-to-ship":      { color: "primary", text: "Ready to Ship" },
  "pending-refund":     { color: "error",   text: "Pending Refund" },   // nothing to ship or hold, a refund waits: only the server sets it (card #89)
  "shipped":            { color: "success", text: "Shipped" },
  "completed":          { color: "success", text: "Completed" },
  "cancelled":          { color: "light",   text: "Cancelled" },
  "merged":             { color: "light",   text: "Merged" },   // merged into another order (card #67); only in All
};

export interface OrderStatusDisplay extends OrderStatusDetail {
  key: string;        // display group key, or the raw status for statuses outside the groups
  verifying: boolean; // a payment slip is waiting for verification
}

const READY_TO_SHIP = ["paid-2", "packed", "wait-tracking", "tracked", "wait-shipping"];

function groupOf(o: { status: string; is_rts?: boolean; bill2?: { status?: string | null; unit_prices_id?: string | null } | null }): string {
  const s = o.status;
  if (s === "pending-payment-1" || s === "wait-verify-1") return o.is_rts ? "pending-payment" : "pending-cn-payment";
  if (s === "paid-1") return o.is_rts ? "ready-to-ship" : "cn-paid";
  if (s === "wait-verify-2") return "pending-th-payment";
  if (s === "pending-payment-2") {
    // The admin API sends bill2.status "pending" when bill 2 was never created, so no unit_prices_id = not started.
    const b2 = o.bill2?.unit_prices_id ? o.bill2.status : "";
    return !b2 || b2 === "draft" ? "pending-th-invoice" : "pending-th-payment";
  }
  if (READY_TO_SHIP.includes(s)) return "ready-to-ship";
  return s;
}

export function getOrderStatusDisplay(o: Parameters<typeof groupOf>[0]): OrderStatusDisplay {
  const key = groupOf(o);
  const d = STATUS_DISPLAY_GROUPS[key] ?? ORDER_STATUS_DETAILS[key] ?? { color: "light", text: key };
  return { key, ...d, verifying: o.status === "wait-verify-1" || o.status === "wait-verify-2" };
}

// Filter options: the display groups, then every raw status that is not part of a group.
const GROUPED_RAW = new Set(["pending-payment-1", "wait-verify-1", "paid-1", "pending-payment-2", "wait-verify-2", ...READY_TO_SHIP]);
export const STATUS_FILTER_OPTIONS = [
  ...Object.entries(STATUS_DISPLAY_GROUPS),
  ...Object.entries(ORDER_STATUS_DETAILS).filter(([k]) => !GROUPED_RAW.has(k) && !(k in STATUS_DISPLAY_GROUPS)),
].map(([value, d]) => ({ value, label: d.text }));

// "Update Order Status" menu (option A): the admin picks a display group; each order gets its own real key.
export function updateStatusGroups(orders: { is_rts?: boolean }[]): string[] {
  const rts = orders.filter(o => o.is_rts).length;
  const common = ["ready-to-ship", "shipped", "completed", "cancelled"];
  if (rts === orders.length) return ["pending-payment", ...common];
  if (rts === 0) return ["pending-cn-payment", "cn-paid", "pending-th-payment", ...common];
  return common;
}

export function statusKeyForGroup(group: string, isRts?: boolean): string {
  switch (group) {
    case "pending-payment":
    case "pending-cn-payment": return "pending-payment-1";
    case "cn-paid":            return "paid-1";
    case "pending-th-payment": return "pending-payment-2";
    case "ready-to-ship":      return isRts ? "paid-1" : "paid-2";
    default:                   return group; // shipped / completed / cancelled
  }
}
