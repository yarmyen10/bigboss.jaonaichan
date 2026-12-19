import type { OrderListRow } from "../../interfaces/order.jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import Badge from "../ui/badge/Badge";
import OrderStatusBadge from "./OrderStatusBadge";
import { OrderRowMenuButton, useOrderRowMenu, type OrderRowActions } from "./OrderRowMenu";
import { fmtDate, owes, statusInput, TypeChip } from "./OrderListTable";
import { MergeChip, MergedLink, RefundChip } from "./MergeChips";

interface Props extends OrderRowActions {
  rows: OrderListRow[];
  onRestore: (o: OrderListRow) => void;
  onOpenOrder: (id: number) => void;   // "→ ORD-…" on a merged order: its main order
}

// The Order Management list below lg: one dense bordered row per order instead of the table (which needs sideways scrolling).
// Tap a row = the same drawer as a table row; the ⋯ menu is the table's menu. No checkboxes here (bulk actions stay on the table).
export default function OrderListCards({ rows, onRestore, onOpenOrder, ...actions }: Props) {
  const rowMenu = useOrderRowMenu(actions);

  return (
    <>
      <ul className="divide-y divide-gray-100 dark:divide-white/[0.05]">
        {rows.map(o => {
          const no = formatOrderNo(o.id);
          return (
            <li
              key={o.id}
              data-order-card
              onClick={() => actions.onView(o)}
              className="flex min-h-11 cursor-pointer flex-col gap-1 py-2 pl-4 pr-2 hover:bg-gray-50 dark:hover:bg-white/[0.02]"
            >
              <div className="flex items-start justify-between gap-2 pr-2">
                <button type="button" onClick={e => { e.stopPropagation(); actions.onView(o); }} className="shrink-0 whitespace-nowrap font-semibold text-gray-800 hover:text-brand-500 dark:text-white/90">{no}</button>
                <div className="flex flex-wrap items-center justify-end gap-x-2">
                  <OrderStatusBadge order={statusInput(o)} />
                  {o.list.can_restore && <button type="button" onClick={e => { e.stopPropagation(); onRestore(o); }} aria-label={`กู้คืน ${no}`} className="h-10 text-theme-xs text-brand-500 hover:text-brand-600">↺ กู้คืน</button>}
                  {o.list.merge && <MergeChip size={o.list.merge.group_size} />}
                  {o.list.merged_into && <MergedLink into={o.list.merged_into} onOpen={onOpenOrder} />}
                  {o.list.merge && o.list.merge.refund_due > 0 && <RefundChip amount={o.list.merge.refund_due} />}
                  {o.list.edited && <span data-edited title="แอดมินแก้ไขบิล"><Badge size="sm" color="info">✎ แก้ไขแล้ว</Badge></span>}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-theme-xs text-gray-500 dark:text-gray-400">
                  <TypeChip rts={o.is_rts} round={o.list.round} />
                  <span>{fmtDate(o.date)}</span>
                  <span title={o.customer.name || undefined}>{o.customer.username || "—"}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="font-semibold text-gray-800 dark:text-white/90">฿{o.list.total_amount.toLocaleString()}</span>
                  <OrderRowMenuButton row={o} menu={rowMenu.menu} toggle={rowMenu.toggle} size="size-10" />
                </div>
              </div>
              {owes(o) && (
                <p data-owes className="text-theme-xs text-gray-500 dark:text-gray-400">จ่าย {o.list.bills_paid}/{o.list.bills_total} บิล · ค้าง ฿{o.list.outstanding.toLocaleString()}</p>
              )}
            </li>
          );
        })}
      </ul>
      {rowMenu.portal}
    </>
  );
}
