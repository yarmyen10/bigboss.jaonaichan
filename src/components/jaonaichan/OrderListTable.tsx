import type { OrderListRow, OrderSortDir, OrderSortKey } from "../../interfaces/order.jaonaichan";
import { getOrderStatusDisplay, STATUS_PROGRESS_COLOR } from "../../config/orderStatus.jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../ui/table";
import Checkbox from "../form/input/Checkbox";
import OrderStatusBadge from "./OrderStatusBadge";
import Badge from "../ui/badge/Badge";
import { OrderRowMenuButton, useOrderRowMenu } from "./OrderRowMenu";
import { MergeChip, MergedLink, RefundChip } from "./MergeChips";

/** The order as getOrderStatusDisplay wants it: the list's raw bill 2 status ('' = not started) decides Draft vs Payment, same as the server's tab. */
export const statusInput = (o: OrderListRow) => ({
  status: o.status,
  is_rts: o.is_rts,
  bill2: { status: o.list.bill2_status, unit_prices_id: o.bill2?.unit_prices_id ?? null },
});

/** "2031-03-12 10:00:00" → "12/03/2031" (the date as the shop's clock wrote it: no time-zone conversion). */
export const fmtDate = (s: string | null | undefined): string => {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
};

const TH = "px-3 py-3 text-start text-theme-xs font-medium whitespace-nowrap text-gray-500 dark:text-gray-400";
const TD = "px-3 py-3 text-theme-sm whitespace-nowrap";

export const COLUMNS: { key: OrderSortKey; label: string; end?: boolean }[] = [
  { key: "id", label: "Order no." },
  { key: "type", label: "Type" },
  { key: "date", label: "Date" },
  { key: "customer", label: "Customer" },
  { key: "status", label: "Status" },
  { key: "total", label: "Total", end: true },
  { key: "progress", label: "Progress" },
];

/** Something was paid and part is still due: the list shows "ค้าง ฿…" (table Total column, phone card line 3). */
export const owes = (o: OrderListRow) => o.list.paid_amount > 0 && o.list.outstanding > 0;

/** "RTS" / "Pre-order #26" / "Pre-order" */
export const typeLabel = (rts: boolean | undefined, round: string | null) => rts ? "RTS" : round ? `Pre-order #${round}` : "Pre-order";

/** ⚡ RTS or Pre-order #<round> — the list row and the order drawer */
export function TypeChip({ rts, round }: { rts?: boolean; round: string | null }) {
  return rts ? (
    <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-theme-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">⚡ RTS</span>
  ) : (
    <span className="inline-flex items-center rounded-full border border-gray-300 bg-white px-2 py-0.5 text-theme-xs font-medium text-gray-700 dark:border-gray-700 dark:bg-transparent dark:text-gray-300">
      {typeLabel(rts, round)}
    </span>
  );
}

function Progress({ o }: { o: OrderListRow }) {
  const bar = STATUS_PROGRESS_COLOR[getOrderStatusDisplay(statusInput(o)).color];
  const pct = o.list.progress;
  return (
    <div className="w-28">
      <div className="mb-1 flex items-center justify-between gap-2 text-theme-xs text-gray-500 dark:text-gray-400">
        <span>{pct}%</span>
        <span>จ่าย {o.list.bills_paid}/{o.list.bills_total} บิล</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-700" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`ความคืบหน้า ${formatOrderNo(o.id)}`}>
        <div className={`h-1.5 rounded-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

interface Props {
  rows: OrderListRow[];
  sort: { key: OrderSortKey; dir: OrderSortDir };
  onSort: (key: OrderSortKey) => void;
  selected: Set<number>;
  onToggle: (id: number) => void;
  onToggleAll: (checked: boolean) => void;
  onView: (o: OrderListRow) => void;
  onInvoice: (o: OrderListRow) => void;
  onUpdateStatus: (o: OrderListRow) => void;
  onPack: (o: OrderListRow) => void;
  onRestore: (o: OrderListRow) => void;
  onEditBill: (o: OrderListRow) => void;   // ✎ Edit Bill (business-rules §5A): the drawer opens in edit mode
  onOpenOrder: (id: number) => void;       // "→ ORD-…" on a merged order: its main order
}

// The Order Management table (card #66). Wider than a phone: the box around it scrolls sideways, the page does not.
export default function OrderListTable({ rows, sort, onSort, selected, onToggle, onToggleAll, onView, onInvoice, onUpdateStatus, onPack, onRestore, onEditBill, onOpenOrder }: Props) {
  const rowMenu = useOrderRowMenu({ onView, onInvoice, onUpdateStatus, onPack, onEditBill });

  const allSelected = rows.length > 0 && rows.every(r => selected.has(r.id));

  return (
    // relative: the sr-only spans inside the cells are absolute, and without this box as their containing block they would widen the whole page.
    // w-0 min-w-full: the table is wider than the page, but the layout column (xl:flex, no min-w-0) must not grow to the table width.
    <div className="relative w-0 min-w-full overflow-x-auto">
      <Table>
        <TableHeader className="border-b border-gray-100 dark:border-white/[0.05]">
          <TableRow>
            <TableCell isHeader className={`${TH} w-10`}>
              <Checkbox checked={allSelected} onChange={onToggleAll} aria-label="เลือกทุกรายการในหน้านี้" />
            </TableCell>
            {COLUMNS.map(c => (
              <TableCell isHeader key={c.key} ariaSort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={`${TH} ${c.end ? "text-end" : ""}`}>
                <button
                  type="button"
                  onClick={() => onSort(c.key)}
                  aria-label={`เรียงตาม ${c.label}`}
                  className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-gray-800 dark:hover:text-white ${sort.key === c.key ? "text-brand-500" : ""}`}
                >
                  {c.label}
                  <span aria-hidden="true">{sort.key === c.key ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span>
                </button>
              </TableCell>
            ))}
            <TableCell isHeader className={`${TH} w-10`}><span className="sr-only">เมนู</span></TableCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(o => {
            const no = formatOrderNo(o.id);
            return (
              <TableRow
                key={o.id}
                onClick={() => onView(o)}
                className={`cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-white/[0.05] dark:hover:bg-white/[0.02] ${selected.has(o.id) ? "bg-brand-50/40 dark:bg-brand-500/5" : ""}`}
              >
                <TableCell className={TD} onClick={e => e.stopPropagation()}>
                  <Checkbox checked={selected.has(o.id)} onChange={() => onToggle(o.id)} aria-label={`เลือก ${no}`} />
                </TableCell>
                <TableCell className={`${TD} font-semibold text-gray-800 dark:text-white/90`}>
                  <button type="button" onClick={e => { e.stopPropagation(); onView(o); }} className="font-semibold hover:text-brand-500">{no}</button>
                </TableCell>
                <TableCell className={TD}><TypeChip rts={o.is_rts} round={o.list.round} /></TableCell>
                <TableCell className={`${TD} text-gray-700 dark:text-gray-300`}>{fmtDate(o.date)}</TableCell>
                <TableCell className={`${TD} font-semibold text-gray-800 dark:text-white/90`}>
                  <span title={o.customer.name || undefined}>{o.customer.username || "—"}</span>
                </TableCell>
                <TableCell className={TD}>
                  <span className="flex items-center gap-2">
                    <OrderStatusBadge order={statusInput(o)} />
                    {o.list.can_restore && <button type="button" onClick={e => { e.stopPropagation(); onRestore(o); }} aria-label={`กู้คืน ${no}`} className="h-10 text-theme-xs text-brand-500 hover:text-brand-600">↺ กู้คืน</button>}
                    {o.list.merge && <MergeChip size={o.list.merge.group_size} />}
                    {o.list.merged_into && <MergedLink into={o.list.merged_into} onOpen={onOpenOrder} />}
                    {o.list.merge && o.list.merge.refund_due > 0 && <RefundChip amount={o.list.merge.refund_due} />}
                    {o.list.edited && <span data-edited title="แอดมินแก้ไขบิล"><Badge size="sm" color="info">✎ แก้ไขแล้ว</Badge></span>}
                  </span>
                </TableCell>
                <TableCell className={`${TD} text-end`}>
                  <span className="font-semibold text-gray-800 dark:text-white/90">฿{o.list.total_amount.toLocaleString()}</span>
                  {owes(o) && <span className="block text-theme-xs text-gray-500 dark:text-gray-400">ค้าง ฿{o.list.outstanding.toLocaleString()}</span>}
                </TableCell>
                <TableCell className={TD}><Progress o={o} /></TableCell>
                <TableCell className={`${TD} text-end`} onClick={e => e.stopPropagation()}>
                  <OrderRowMenuButton row={o} menu={rowMenu.menu} toggle={rowMenu.toggle} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {rowMenu.portal}
    </div>
  );
}
