import { Fragment, useEffect, useState } from "react";
import type { MergeCustomer, MergeHistoryOrder, MergeOrderRow, MergePreview, OrderDetailResponse } from "../../interfaces/order.jaonaichan";
import { ORDER_STATUS_DETAILS, STATUS_DISPLAY_GROUPS, STATUS_PROGRESS_COLOR } from "../../config/orderStatus.jaonaichan";
import { postMergePreview } from "../../services/jaonaichan";
import { useMinWidth } from "../../hooks/useMinWidth";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../ui/table";
import Badge from "../ui/badge/Badge";
import Button from "../ui/button/Button";
import Checkbox from "../form/input/Checkbox";
import { fmtDate, TypeChip } from "./OrderListTable";
import MergeConfirmDialog, { MERGE_BUTTON } from "./MergeConfirmDialog";

const TH = "px-3 py-3 text-start text-theme-xs font-medium whitespace-nowrap text-gray-500 dark:text-gray-400";
const TH_END = TH.replace("text-start", "text-end");   // both classes together: text-start wins
const TD = "px-3 py-3 text-theme-sm whitespace-nowrap";
const baht = (n: number) => `฿${Number(n).toLocaleString()}`;

// the row carries the status's display name; its colour is the one the order list uses for that name
const GROUP_BY_TEXT = new Map(Object.values(STATUS_DISPLAY_GROUPS).map(g => [g.text, g]));
const statusOf = (label: string) => GROUP_BY_TEXT.get(label) ?? ORDER_STATUS_DETAILS[label] ?? { color: "light" as const, text: label };

function StatusBadge({ o }: { o: { label: string } }) {
  const d = statusOf(o.label);
  return <Badge size="sm" color={d.color}>{d.text}</Badge>;
}

function Progress({ o }: { o: MergeOrderRow }) {
  return (
    <div className="w-28">
      <div className="mb-1 flex items-center justify-between gap-2 text-theme-xs text-gray-500 dark:text-gray-400">
        <span>{o.progress}%</span>
        <span>จ่าย {o.bills_paid}/{o.bills_total} บิล</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-700" role="progressbar" aria-valuenow={o.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`ความคืบหน้า ${o.no}`}>
        <div className={`h-1.5 rounded-full ${STATUS_PROGRESS_COLOR[statusOf(o.label).color]}`} style={{ width: `${o.progress}%` }} />
      </div>
    </div>
  );
}

// Checkbox draws a faint tick on a disabled box, which reads as "ticked": an order that cannot merge gets a plain empty box (prototype)
const OrderBox = ({ o, checked, onChange }: { o: MergeOrderRow; checked: boolean; onChange: () => void }) => o.eligible
  ? <Checkbox checked={checked} onChange={onChange} aria-label={`เลือก ${o.no}`} />
  : <input type="checkbox" disabled aria-label={`เลือก ${o.no}`} className="size-5 appearance-none rounded-md border border-gray-300 bg-gray-100 dark:border-gray-700 dark:bg-white/5" />;

const ViewLink =({ o, onView, className }: { o: MergeOrderRow; onView: (id: number) => void; className: string }) => (
  <button type="button" aria-label={`ดู ${o.no}`} onClick={e => { e.stopPropagation(); onView(o.id); }} className={`px-2 text-theme-xs text-brand-500 hover:text-brand-600 dark:text-brand-400 dark:hover:text-brand-300 ${className}`}>ดู</button>
);

// The "🔗 รวมบิล N ออเดอร์" button of one customer. The preview is asked on every tick change (300 ms after the last one, once 2 orders are ticked)
// so the reason a set cannot merge sits next to the button; the same answer opens the confirm dialog. Read only.
function MergeAction({ customer, ids, onOpen }: { customer: MergeCustomer; ids: number[]; onOpen: (preview: MergePreview) => void }) {
  const key = ids.join(",");
  const [state, setState] = useState<{ key: string; preview?: MergePreview; error?: string } | null>(null);

  useEffect(() => {
    if (!key.includes(",")) return;   // fewer than 2 ticked: nothing to ask
    let stale = false;
    const t = setTimeout(() => {
      postMergePreview(key.split(",").map(Number))
        .then(res => {
          if (!res || !("ok" in res)) throw new Error((res as { message?: string })?.message || "");
          if (!stale) setState({ key, preview: res });
        })
        .catch(e => { if (!stale) setState({ key, error: (e as Error).message || "คำนวณไม่สำเร็จ กรุณาลองใหม่" }); });
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [key]);

  const current = state?.key === key ? state : null;   // an answer for an older set of ticks is not an answer
  const preview = current?.preview;
  const why = ids.length === 1 ? "เลือกอย่างน้อย 2 ออเดอร์" : current?.error ?? (preview && !preview.ok ? preview.block : null);
  const ready = ids.length > 1 && !!preview?.ok;

  return (
    <div data-merge-action={customer.username} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
      {why && <p data-merge-why className="text-theme-sm text-error-700 dark:text-error-400 sm:text-end">⚠ {why}</p>}
      <button type="button" disabled={!ready} onClick={() => preview && onOpen(preview)} className={`${MERGE_BUTTON} w-full sm:w-auto`}>
        🔗 รวมบิล{ids.length > 1 ? ` ${ids.length} ออเดอร์` : ""}
      </button>
    </div>
  );
}

interface PanelProps {
  customer: MergeCustomer;
  selected: Set<number>;
  onToggle: (id: number) => void;
  onView: (id: number) => void;
  onOpen: (preview: MergePreview, ids: number[]) => void;
}

// What opens under a customer row: its orders (table from lg, cards below) and the merge button.
function CustomerOrders({ customer, selected, onToggle, onView, onOpen, wide }: PanelProps & { wide: boolean }) {
  const orders = [...customer.orders].sort((a, b) => b.id - a.id);
  const ids = orders.filter(o => o.eligible && selected.has(o.id)).map(o => o.id).sort((a, b) => a - b);

  return (
    <div className="space-y-4">
      {wide ? (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <Table>
            <TableHeader className="border-b border-gray-100 dark:border-white/[0.05]">
              <TableRow>
                <TableCell isHeader className={`${TH} w-10`}><span className="sr-only">เลือก</span></TableCell>
                {["Order no.", "Type", "Date", "Status"].map(h => <TableCell isHeader key={h} className={TH}>{h}</TableCell>)}
                <TableCell isHeader className={TH_END}>Total</TableCell>
                <TableCell isHeader className={TH}>Progress</TableCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map(o => (
                <TableRow key={o.id} className={`border-b border-gray-100 last:border-0 dark:border-white/[0.05] ${!o.eligible ? "bg-gray-50 text-gray-500 dark:bg-white/[0.02] dark:text-gray-400" : selected.has(o.id) ? "bg-brand-50 dark:bg-brand-500/10 dark:text-gray-300" : "dark:text-gray-300"}`}>
                  <TableCell className={TD}>
                    <OrderBox o={o} checked={selected.has(o.id)} onChange={() => onToggle(o.id)} />
                  </TableCell>
                  <TableCell className={`${TD} font-semibold ${o.eligible ? "text-gray-800 dark:text-white/90" : ""}`}>{o.no}<ViewLink o={o} onView={onView} className="h-6" /></TableCell>
                  <TableCell className={TD}><TypeChip rts={o.rts} round={o.round} />{o.bill && <span className="ml-2 text-theme-xs text-gray-500 dark:text-gray-400">· {o.bill}</span>}</TableCell>
                  <TableCell className={TD}>{fmtDate(o.date)}</TableCell>
                  <TableCell className={TD}>
                    <StatusBadge o={o} />
                    {!o.eligible && <span data-merge-reason className="ml-2 text-theme-xs text-gray-500 dark:text-gray-400">รวมไม่ได้ · {o.reason}</span>}
                  </TableCell>
                  <TableCell className={`${TD} text-end font-semibold ${o.eligible ? "text-gray-800 dark:text-white/90" : ""}`}>{baht(o.total)}</TableCell>
                  <TableCell className={TD}><Progress o={o} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white dark:divide-white/[0.05] dark:border-gray-800 dark:bg-gray-900">
          {orders.map(o => (
            <li
              key={o.id}
              data-merge-order={o.id}
              onClick={() => o.eligible && onToggle(o.id)}
              className={`flex items-start gap-1 py-2 pl-1 pr-3 ${!o.eligible ? "bg-gray-50 text-gray-500 dark:bg-white/[0.02] dark:text-gray-400" : `cursor-pointer ${selected.has(o.id) ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}`}
            >
              {/* the 40px box is the tap target: a tap on its padding ticks too, a tap on the box itself is the checkbox's own */}
              <div className="flex size-10 shrink-0 items-center justify-center" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget && o.eligible) onToggle(o.id); }}>
                <OrderBox o={o} checked={selected.has(o.id)} onChange={() => onToggle(o.id)} />
              </div>
              <div className="min-w-0 flex-1 space-y-1 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-semibold ${o.eligible ? "text-gray-800 dark:text-white/90" : ""}`}>{o.no}</span>
                  <StatusBadge o={o} />
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-theme-xs text-gray-500 dark:text-gray-400">
                  <TypeChip rts={o.rts} round={o.round} />
                  {o.bill && <span>· {o.bill}</span>}
                  <span>{fmtDate(o.date)}</span>
                  <span className={`ml-auto text-theme-sm font-semibold ${o.eligible ? "text-gray-800 dark:text-white/90" : ""}`}>{baht(o.total)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Progress o={o} />
                  <ViewLink o={o} onView={onView} className="h-10" />
                </div>
                {!o.eligible && <p data-merge-reason className="text-theme-xs">รวมไม่ได้ · {o.reason}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <MergeAction customer={customer} ids={ids} onOpen={p => onOpen(p, ids)} />
    </div>
  );
}

// เก็บเพิ่ม / โอนคืน: the amount still open is emphasised (prototype .owe), a settled one gets a tick, none is a dash
function Settled({ amount, done, doneText }: { amount: number; done: boolean; doneText: string }) {
  if (amount <= 0) return <>—</>;
  if (!done) return <span className="font-semibold text-warning-700 dark:text-warning-400">{baht(amount)}</span>;
  return <span><span aria-hidden="true">✓ </span>{baht(amount)}<span className="sr-only"> {doneText}</span></span>;
}

interface HistoryProps {
  orders: MergeHistoryOrder[];
  isLoading: boolean;
  loadError: boolean;
  searching: boolean;
  wide: boolean;
  onRetry: () => void;
  onView: (orderId: number) => void;
}

const historyView = (o: MergeHistoryOrder, onView: (id: number) => void) => (
  <button type="button" aria-label={`ดู ${o.no}`} onClick={e => { e.stopPropagation(); onView(o.id); }} className="inline-flex h-10 items-center font-semibold text-gray-800 hover:text-brand-500 dark:text-white/90">{o.no}</button>
);

// รวมแล้ว: the main orders whose merge is still in force (GET /merge/history). A row opens the order drawer.
function MergeHistory({ orders, isLoading, loadError, searching, wide, onRetry, onView }: HistoryProps) {
  if (loadError) return (
    <div className="px-4 py-12 text-center sm:px-6">
      <p className="mb-4 text-sm text-error-600">โหลดประวัติการรวมบิลไม่สำเร็จ</p>
      <Button size="sm" onClick={onRetry}>ลองใหม่</Button>
    </div>
  );
  if (isLoading && orders.length === 0) return <p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>;
  if (orders.length === 0) return (
    <div className="px-4 py-12 text-center sm:px-6">
      <p className="font-semibold text-gray-800 dark:text-white/90">{searching ? "ไม่พบการรวมบิลที่ตรงกับคำค้นหา" : "ยังไม่มีการรวมบิล"}</p>
    </div>
  );
  const sources = (o: MergeHistoryOrder) => o.sources.map(s => s.no).join(", ");
  return wide ? (
    <div aria-busy={isLoading} className={`relative w-0 min-w-full overflow-x-auto ${isLoading ? "opacity-60" : ""}`}>
      <Table>
        <TableHeader className="border-y border-gray-100 dark:border-white/[0.05]">
          <TableRow>
            {["Order no.", "Customer", "รวมจาก", "Status"].map(h => <TableCell isHeader key={h} className={TH}>{h}</TableCell>)}
            {["เก็บเพิ่ม", "โอนคืน"].map(h => <TableCell isHeader key={h} className={TH_END}>{h}</TableCell>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map(o => (
            <TableRow key={o.id} onClick={() => onView(o.id)} className="cursor-pointer border-b border-gray-100 hover:bg-gray-50 dark:border-white/[0.05] dark:text-gray-300 dark:hover:bg-white/[0.02]">
              <TableCell className={TD}><span className="inline-flex items-center gap-2">{historyView(o, onView)}<TypeChip rts={o.rts} round={o.round} /></span></TableCell>
              <TableCell className={`${TD} font-semibold text-gray-800 dark:text-white/90`}><span title={o.name || undefined}>{o.username || "—"}</span></TableCell>
              <TableCell className={TD}>{sources(o)}</TableCell>
              <TableCell className={TD}><StatusBadge o={o} /></TableCell>
              <TableCell className={`${TD} text-end`}><Settled amount={o.collect} done={o.collect_paid} doneText="จ่ายแล้ว" /></TableCell>
              <TableCell className={`${TD} text-end`}><Settled amount={o.refund} done={!!o.refund_done_at} doneText="โอนคืนแล้ว" /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  ) : (
    <ul aria-busy={isLoading} className={`divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/[0.05] dark:border-white/[0.05] ${isLoading ? "opacity-60" : ""}`}>
      {orders.map(o => (
        <li key={o.id} data-merge-history={o.id} onClick={() => onView(o.id)} className="cursor-pointer space-y-2 px-4 py-3 hover:bg-gray-50 dark:hover:bg-white/[0.02] sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <span className="flex flex-wrap items-center gap-x-2">{historyView(o, onView)}<TypeChip rts={o.rts} round={o.round} /></span>
            <span className="shrink-0"><StatusBadge o={o} /></span>
          </div>
          <p className="text-theme-xs text-gray-500 dark:text-gray-400">
            <span title={o.name || undefined} className="font-semibold text-gray-800 dark:text-white/90">{o.username || "—"}</span> · รวมจาก {sources(o)}
          </p>
          <dl className="grid grid-cols-2 gap-x-4 text-theme-sm text-gray-800 dark:text-white/90">
            <div><dt className="text-theme-xs text-gray-500 dark:text-gray-400">เก็บเพิ่ม</dt><dd><Settled amount={o.collect} done={o.collect_paid} doneText="จ่ายแล้ว" /></dd></div>
            <div><dt className="text-theme-xs text-gray-500 dark:text-gray-400">โอนคืน</dt><dd><Settled amount={o.refund} done={!!o.refund_done_at} doneText="โอนคืนแล้ว" /></dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  customers: MergeCustomer[];
  count: number | null;
  isLoading: boolean;
  loadError: boolean;
  searching: boolean;                 // a search text is on: the empty state says "not found" instead of "none yet"
  onRetry: () => void;
  history: { orders: MergeHistoryOrder[]; count: number | null; isLoading: boolean; loadError: boolean; reload: () => void };   // รวมแล้ว (round 4)
  onView: (orderId: number) => void;  // opens the order drawer
  onMerged: (order: OrderDetailResponse) => void;  // a merge was written: the page shows the toast and reloads the list + this tab
  onStale: () => void;                // a refusal or an unknown result: the page reloads the list + this tab
}

// The 🔗 Merge Bills tab (card #67, business-rules §7.7): who can merge, the preview in the confirm dialog, and the confirm itself.
export default function MergeBillsTab({ customers, count, isLoading, loadError, searching, onRetry, history, onView, onMerged, onStale }: Props) {
  const isLg = useMinWidth(1024);   // ADR rule 10: table from lg, cards below
  const [sub, setSub] = useState<"can" | "done">("can");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState<{ customer: MergeCustomer; ids: number[]; preview: MergePreview } | null>(null);

  const toggleCustomer = (c: MergeCustomer) => {
    const open = expanded.has(c.username);
    setExpanded(prev => { const next = new Set(prev); if (open) next.delete(c.username); else next.add(c.username); return next; });
    // first time open (nothing of this customer ticked yet): tick the suggested set (§7.7)
    if (!open) setSelected(prev => c.orders.some(o => prev.has(o.id)) ? prev : new Set([...prev, ...c.suggested]));
  };
  const toggleOrder = (id: number) => setSelected(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const panel = (c: MergeCustomer) => (
    <CustomerOrders customer={c} selected={selected} onToggle={toggleOrder} onView={onView} onOpen={(preview, ids) => setConfirm({ customer: c, ids, preview })} wide={isLg} />
  );

  return (
    <div>
      <div className="space-y-3 p-4 sm:p-6">
        <div role="tablist" aria-label="รวมบิล" className="inline-flex rounded-xl bg-gray-100 p-1 dark:bg-white/5">
          {([["can", "รวมได้", count], ["done", "รวมแล้ว", history.count]] as const).map(([key, label, n]) => (
            <button key={key} type="button" role="tab" id={`merge-sub-${key}`} aria-selected={sub === key} aria-controls="merge-sub-panel" onClick={() => setSub(key)}
              className={`h-10 rounded-lg px-4 text-sm ${sub === key ? "bg-white font-medium text-gray-800 shadow-theme-xs dark:bg-gray-800 dark:text-white/90" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
              {label}{n !== null ? ` (${n})` : ""}
            </button>
          ))}
        </div>
        {sub === "can" && <p className="text-sm text-gray-600 dark:text-gray-400">
          กดที่แถวลูกค้าเพื่อขยาย ติ๊กออเดอร์แล้วกด "รวมบิล" · เงื่อนไข: Username เดียวกัน · ยังไม่ Packed · <b className="text-gray-700 dark:text-gray-300">RTS+RTS</b> / <b className="text-gray-700 dark:text-gray-300">Bill 1+Bill 1</b> / <b className="text-gray-700 dark:text-gray-300">Bill 2+Bill 2</b> / <b className="text-gray-700 dark:text-gray-300">Bill 2+RTS (จ่ายแล้ว)</b> · Pre-order ต้องรอบเดียวกัน
        </p>}
      </div>

      <div role="tabpanel" id="merge-sub-panel" aria-labelledby={`merge-sub-${sub}`}>
      {sub === "done" ? (
        <MergeHistory orders={history.orders} isLoading={history.isLoading} loadError={history.loadError} searching={searching} wide={isLg} onRetry={history.reload} onView={onView} />
      ) : loadError ? (
        <div className="px-4 py-12 text-center sm:px-6">
          <p className="mb-4 text-sm text-error-600">โหลดรายการรวมบิลไม่สำเร็จ</p>
          <Button size="sm" onClick={onRetry}>ลองใหม่</Button>
        </div>
      ) : isLoading && customers.length === 0 ? (
        <p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>
      ) : customers.length === 0 ? (
        <div className="px-4 py-12 text-center sm:px-6">
          <p className="font-semibold text-gray-800 dark:text-white/90">{searching ? "ไม่พบลูกค้าที่ตรงกับคำค้นหา" : "ตอนนี้ไม่มีลูกค้าที่รวมบิลได้"}</p>
        </div>
      ) : isLg ? (
        <div aria-busy={isLoading} className={`relative w-0 min-w-full overflow-x-auto ${isLoading ? "opacity-60" : ""}`}>
          <Table>
            <TableHeader className="border-y border-gray-100 dark:border-white/[0.05]">
              <TableRow>
                <TableCell isHeader className={`${TH} w-10`}><span className="sr-only">ขยาย</span></TableCell>
                <TableCell isHeader className={TH}>Customer</TableCell>
                <TableCell isHeader className={TH}>ชื่อ</TableCell>
                <TableCell isHeader className={TH_END}>ออเดอร์</TableCell>
                <TableCell isHeader className={TH_END}>รวมได้</TableCell>
                <TableCell isHeader className={TH_END}>ค้างชำระ</TableCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map(c => {
                const open = expanded.has(c.username);
                return (
                  <Fragment key={c.username}>
                  <TableRow onClick={() => toggleCustomer(c)} className={`cursor-pointer border-b border-gray-100 hover:bg-gray-50 dark:border-white/[0.05] dark:text-gray-300 dark:hover:bg-white/[0.02] ${open ? "bg-brand-25 dark:bg-white/[0.02]" : ""}`}>
                    <TableCell className={TD}>
                      <button type="button" aria-expanded={open} aria-label={`${open ? "ย่อ" : "ขยาย"} ${c.username}`} className="flex size-10 items-center justify-center text-gray-500 dark:text-gray-400"><span aria-hidden="true">{open ? "▾" : "▸"}</span></button>
                    </TableCell>
                    <TableCell className={`${TD} font-semibold text-gray-800 dark:text-white/90`}>{c.username}</TableCell>
                    <TableCell className={`${TD} text-gray-800 dark:text-white/90`}>{c.name}<span className="block text-theme-xs text-gray-500 dark:text-gray-400">{c.phone}</span></TableCell>
                    <TableCell className={`${TD} text-end`}>{c.orders_count}</TableCell>
                    <TableCell className={`${TD} text-end`}>{c.eligible_count}</TableCell>
                    <TableCell className={`${TD} text-end`}>{c.due > 0 ? <span className="font-semibold text-warning-700 dark:text-warning-400">{baht(c.due)}</span> : "—"}</TableCell>
                  </TableRow>
                  {open && (
                    <TableRow className="border-b border-gray-100 bg-brand-25 dark:border-white/[0.05] dark:bg-white/[0.02]">
                      <TableCell colSpan={6} className="px-4 pb-4 pt-1">{panel(c)}</TableCell>
                    </TableRow>
                  )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : (
        <ul aria-busy={isLoading} className={`divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/[0.05] dark:border-white/[0.05] ${isLoading ? "opacity-60" : ""}`}>
          {customers.map(c => {
            const open = expanded.has(c.username);
            return (
              <li key={c.username} data-merge-customer={c.username} className={open ? "bg-brand-25 dark:bg-white/[0.02]" : ""}>
                <button type="button" aria-expanded={open} onClick={() => toggleCustomer(c)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-start sm:px-6">
                  <span aria-hidden="true" className="w-4 shrink-0 text-gray-500 dark:text-gray-400">{open ? "▾" : "▸"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-gray-800 dark:text-white/90">{c.username}</span>
                    <span className="block truncate text-theme-sm text-gray-800 dark:text-white/90">{c.name}</span>
                    <span className="block text-theme-xs text-gray-500 dark:text-gray-400">{c.phone}</span>
                  </span>
                  <span className="shrink-0 text-end text-theme-xs text-gray-500 dark:text-gray-400">
                    <span className="block">ออเดอร์ {c.orders_count} · รวมได้ {c.eligible_count}</span>
                    <span className="block">ค้างชำระ {c.due > 0 ? <b className="text-warning-700 dark:text-warning-400">{baht(c.due)}</b> : "—"}</span>
                  </span>
                </button>
                {open && <div className="px-4 pb-4 sm:px-6">{panel(c)}</div>}
              </li>
            );
          })}
        </ul>
      )}
      </div>

      {confirm && <MergeConfirmDialog customer={confirm.customer} ids={confirm.ids} initial={confirm.preview} onClose={() => setConfirm(null)} onStale={onStale} onDone={order => { setSelected(prev => { const next = new Set(prev); confirm.ids.forEach(id => next.delete(id)); return next; }); setConfirm(null); onMerged(order); }} />}
    </div>
  );
}
