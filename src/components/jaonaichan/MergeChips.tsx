import { formatOrderNo } from "../../utils/orderNo";

// The violet marks of a merge (prototype .chip.c-vio / .from): shared by the order list, the drawer, the Edit Bill rows and the confirm dialog.
export const MERGE_CHIP = "rounded-full bg-theme-purple-50 px-2 py-0.5 text-theme-xs font-medium whitespace-nowrap text-theme-purple-700 dark:bg-theme-purple-500/15 dark:text-theme-purple-50";

/** "🔗 รวม N ออเดอร์" on the main order of a merge. */
export const MergeChip = ({ size, className = "" }: { size: number; className?: string }) => (
  <span data-merge-chip className={`inline-flex items-center ${MERGE_CHIP} ${className}`}>🔗 รวม {size} ออเดอร์</span>
);

/** "รอโอนคืน ฿x" / "รอเลขบัญชี ฿x" while the shop still has to pay the customer back (prototype .chip.c-bad) */
export const RefundChip = ({ amount, state }: { amount: number; state: "bank" | "ready" }) => (
  <span data-refund-chip className="inline-flex items-center rounded-full bg-error-50 px-2 py-0.5 text-theme-xs font-medium whitespace-nowrap text-error-700 dark:bg-error-500/15 dark:text-error-400">{state === "ready" ? "รอโอนคืน" : "รอเลขบัญชี"} ฿{amount.toLocaleString()}</span>
);

/** "→ ORD-…" on a merged order's row: opens the main order. */
export const MergedLink = ({ into, onOpen }: { into: { id: number; no: string }; onOpen: (id: number) => void }) => (
  <button type="button" data-merged-link aria-label={`รวมเข้ากับ ${into.no}`} onClick={e => { e.stopPropagation(); onOpen(into.id); }} className="inline-flex h-10 items-center text-theme-xs text-brand-500 hover:text-brand-600 dark:text-brand-400">→ {into.no}</button>
);

/** "+ จาก ORD-…": the item came from another order of the merge. */
export const FromChip = ({ no, id }: { no?: string | null; id?: number | null }) => (
  <span data-from-order className="mt-1 inline-block rounded-md bg-theme-purple-50 px-1.5 text-theme-xs font-medium text-theme-purple-700 dark:bg-theme-purple-500/15 dark:text-theme-purple-50">+ จาก {no ?? (id ? formatOrderNo(id) : "")}</span>
);

/** list / drawer row highlight of an item from another order (prototype .it.add) */
export const FROM_ROW = "border-l-theme-purple-500 bg-theme-purple-25 dark:bg-theme-purple-500/10";
