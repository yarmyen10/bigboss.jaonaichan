import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Modal } from "../ui/modal";
import { AlertModal } from "../ui/modal/AlertModal";
import Badge, { BadgeColor } from "../ui/badge/Badge";
import Button from "../ui/button/Button";
import { Order, OrderBillState, OrderDetailResponse, OrderEditSaved, OrderExtraBill, OrderItem, OrderListRow, OrderSummaryBoxKind } from "../../interfaces/order.jaonaichan";
import { BILL2_REASONS, type Bill2Reason } from "../../interfaces/bill2.jaonaichan";
import { getBillSlipObjectUrl, getOrder, patchOrderShipping, reVerifySlip, reviewExtraBill } from "../../services/jaonaichan";
import { baht } from "../../utils/baht";
import { formatOrderNo } from "../../utils/orderNo";
import OrderStatusBadge from "./OrderStatusBadge";
import { TypeChip, typeLabel } from "./OrderListTable";
import { getOrderStatusDisplay } from "../../config/orderStatus.jaonaichan";
import { OrderBillTarget, RED_BUTTON } from "./OrderBillDialog";
import OrderBillEditor from "./OrderBillEditor";
import { UnmergeTarget } from "./UnmergeDialog";
import { REFUND_LIGHT, REFUND_PRIMARY, RefundTarget } from "./RefundDoneDialog";
import { FROM_ROW, FromChip, MERGE_CHIP } from "./MergeChips";
import { CloseIcon, PencilIcon } from "../../icons";

const stripHtml = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent ?? html;

interface OrderDetailsProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  // footer actions (Order Management); a page that passes none gets no footer
  onInvoice?: (o: Order) => void;
  onUpdateStatus?: (o: Order) => void;
  onPack?: (o: Order) => void;
  onExtraReviewed?: (message: string) => void;   // an extra Thai bill was settled or its slip refused; without it the drawer has no buttons for that
  // ยกเลิกบิล / ↺ กู้คืนบิล (business-rules §5): the page opens its confirm dialog; shown only when the server says can_cancel / can_restore
  onCancelBill?: (t: OrderBillTarget) => void;
  onRestoreBill?: (t: OrderBillTarget) => void;
  reloadKey?: number;   // bump to reload the detail (after a cancel / restore / unmerge)
  // Merge Bills (card #67): "ยกเลิกการรวม" on the main order (the page opens its confirm dialog) and the link from a merged order to its main order
  onUnmerge?: (t: UnmergeTarget) => void;
  onOpenOrder?: (id: number) => void;
  // the refund boxes (card #89): "โอนคืนแล้ว" and "กรอกบัญชีแทน" / "แก้ไข", the page opens its dialogs; without them the boxes have no buttons
  onRefundDone?: (t: RefundTarget) => void;
  onRefundAccount?: (t: RefundTarget) => void;
  // Edit Bill (business-rules §5A): the "✎ Edit" button + edit mode exist only when the page passes onEditSaved
  onEditSaved?: (o: OrderEditSaved) => void;
  editOnOpen?: boolean; // open straight in edit mode (the table's ⋯ "✎ Edit Bill"), when the server allows it
}

const PAYMENT_LABEL: Record<string, string> = {
  promptpay_qr:  "PromptPay QR",
  bank_transfer: "Bank Transfer",
  cod:           "Cash on Delivery",
};

function parseAddressLines(raw: string): string[] {
  return raw
    .split(/<br\s*\/?>/i)
    .map((line) => line.replace(/<[^>]+>/g, "").trim())
    .filter(Boolean);
}

/** "2031-03-12 10:05:00" → "12/03/2031 10:05" (business-rules §3: the detail shows DD/MM/YYYY HH:mm, as the shop's clock wrote it) */
export const fmtDateTime = (s?: string | null): string => {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : "—";
};

/** item options as the customer chose them; internal meta (keys starting with "_", e.g. _reduced_stock) is never shown */
const itemOptions = (item: OrderItem) =>
  item.variation.filter(v => !v.key.startsWith("_")).map(v => `${v.key}: ${stripHtml(v.value)}`).join(", ");

const BILL_STATE: Record<OrderBillState, { chip: string; color: BadgeColor; sub: string }> = {
  paid:      { chip: "Paid", color: "success", sub: "จ่ายแล้ว" },
  verify:    { chip: "Waiting for Verification", color: "info", sub: "ลูกค้าส่งสลิปแล้ว รอตรวจ" },
  pending:   { chip: "Pending", color: "warning", sub: "รอลูกค้าชำระ" },
  draft:     { chip: "Draft · ลูกค้ายังไม่เห็น", color: "light", sub: "แอดมินกำลังจัดการที่ Bill 2 Unit Prices" },
  none:      { chip: "", color: "light", sub: "ยังไม่ออกบิล" },
  cancelled: { chip: "Cancelled", color: "light", sub: "ยกเลิกแล้ว" },
  offset:    { chip: "หักแล้ว", color: "success", sub: "ไม่ต้องจ่ายเพิ่ม" },   // a merged bill covered by shipping paid before: not money paid
  "no-payment": { chip: "ไม่ต้องชำระ", color: "success", sub: "ออกบิลแล้ว ไม่มียอดที่ลูกค้าต้องชำระ" },
};

const REFUND_BOX = "border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-400";
const UNMERGE_BUTTON = "inline-flex h-10 items-center justify-center rounded-lg border border-gray-200 bg-white px-4 text-sm font-medium text-error-500 shadow-theme-xs transition hover:bg-error-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-white/[0.03]";

// business-rules §4: ONE coloured box under ยอดทั้งหมด / จ่ายแล้ว
const MUTED_BOX = "border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-300";
const SUMMARY_BOX: Record<OrderSummaryBoxKind, { label: string; cls: string }> = {
  due:          { label: "ต้องชำระเพิ่ม", cls: "border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400" },
  verify:       { label: "รอตรวจสลิป", cls: "border-blue-light-200 bg-blue-light-50 text-blue-light-700 dark:border-blue-light-500/30 dark:bg-blue-light-500/15 dark:text-blue-light-400" },
  paid:         { label: "ชำระครบแล้ว", cls: "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/15 dark:text-success-400" },
  draft:        { label: "Bill 2 ยังเป็นร่าง (ลูกค้ายังไม่เห็น)", cls: MUTED_BOX },
  "wait-bill2": { label: "ต้องชำระเพิ่ม", cls: MUTED_BOX },
  cancelled:    { label: "ยกเลิกบิลแล้ว", cls: MUTED_BOX },
  refund:       { label: "ร้านต้องคืนเงินลูกค้า", cls: REFUND_BOX },
};

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  const id = `order-drawer-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h3 id={id} className="text-theme-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const EDIT_ICON_BTN = "flex size-10 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-brand-500 dark:text-gray-400 dark:hover:bg-white/[0.06]";

const CARRIER_META: Record<string, { bg: string; label: string; url: (n: string) => string }> = {
  kerry:    { bg: 'bg-[#E30013] text-white', label: 'KEX',   url: n => `https://th.kex-express.com/en/track/?track=${encodeURIComponent(n)}` },
  flash:    { bg: 'bg-[#FF6B00] text-white', label: 'FLASH', url: n => `https://flashexpress.com/tracking/?se=${encodeURIComponent(n)}` },
  jt:       { bg: 'bg-[#E8000D] text-white', label: 'J&T',   url: n => `https://www.jtexpress.co.th/index/query/gzquery.html?bills=${encodeURIComponent(n)}` },
  thaipost: { bg: 'bg-[#6B2D8B] text-white', label: 'POST',  url: n => `https://track.thailandpost.co.th/?trackNumber=${encodeURIComponent(n)}` },
  spx:      { bg: 'bg-[#EE4D2D] text-white', label: 'SPX',   url: n => `https://spx.co.th/track?${encodeURIComponent(n)}` },
};

function TrackingCard({ tracking }: { tracking: Array<{ carrier: string; number: string }> }) {
  return (
    <Section title="TRACKING">
      <div className="flex flex-col gap-2">
        {tracking.map((p, i) => {
          const meta = CARRIER_META[p.carrier] ?? { bg: 'bg-gray-400 text-white', label: p.carrier.toUpperCase(), url: () => '' };
          const url  = meta.url(p.number);
          return (
            <div key={i} className="flex items-center gap-3 rounded-lg border border-gray-100 dark:border-gray-700 px-3 py-2.5">
              <span className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-bold ${meta.bg}`}>
                {meta.label}
              </span>
              <span className="flex-1 font-mono text-sm text-gray-800 dark:text-gray-200 select-all">
                {p.number}
              </span>
              {url && (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 flex items-center gap-1.5 text-xs text-brand-500 hover:text-brand-600 transition"
                >
                  <svg className="size-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 3H17M17 3V9M17 3L9 11M8 5H5C3.895 5 3 5.895 3 7V15C3 16.105 3.895 17 5 17H13C14.105 17 15 16.105 15 15V12"/>
                  </svg>
                  Track
                </a>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function Bill2ItemsTable({ items, bill2 }: { items: OrderItem[]; bill2: Order["bill2"] }) {
  const upMap: Record<number, number> = bill2.unit_prices ?? {}, after = bill2.after?.lines;
  const csMap: Record<number, number> = bill2.china_shipping_by_product ?? {};
  const ifMap: Record<number, number> = bill2.import_fee_by_product ?? {};
  const esMap: Record<number, number> = bill2.extra_shipping_by_product ?? {};

  // The maps are by order item. Old bills are by product: the first line of it takes the amount (after a merge a second one must not count it again).
  const seen = new Set<number>();
  const rows = items.map(item => {
    const pid = item.product.id, first = !seen.has(pid);
    seen.add(pid);
    const of = (map: Record<number, number>) => Number(map[item.item_id] ?? (first ? map[pid] : 0) ?? 0);
    const line = bill2.lines?.[item.item_id] ?? { ship: item.quantity, hold: 0, refund: 0, reason: "", price: 0 };
    const extra = of(upMap) * line.ship + of(esMap), cs = of(csMap), fee = of(ifMap);   // Extra Items is per shipped piece, the others are line totals
    return { id: item.item_id, name: item.name, from: "", qty: item.quantity, line, extra, cs, fee, total: extra + cs + fee };
  }).concat((bill2.carry ?? []).map(l => {   // held pieces of an earlier order: line totals, not in the maps
    const extra = l.extraItems + l.extraShipping;
    return { id: l.item_id, name: l.name, from: `ของค้างจากรอบ ${l.from} · ${l.no}${l.paid ? ` · เก็บค่าส่งแล้ว${l.paid < l.ship + l.hold + l.refund ? ` ×${l.paid}` : ""}` : ""}`, qty: l.ship + l.hold + l.refund, line: l, extra, cs: l.china, fee: l.import, total: extra + l.china + l.import };
  }));
  const extras = rows.reduce((n, r) => n + r.extra, 0), refund = bill2.refund ?? 0, rewards = (bill2.rewards ?? []).filter(r => r.type !== "gift"), gifts = bill2.gifts ?? [];
  const hasData = rows.some(r => r.total > 0 || r.line.ship < r.qty) || (bill2.local_shipping ?? 0) > 0 || rewards.length > 0 || gifts.length > 0;

  if (!hasData) {
    return <p className="text-sm text-gray-400 dark:text-gray-500">No Bill 2 data yet.</p>;
  }

  const dash = <span className="text-gray-300 dark:text-gray-700">—</span>;

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-white/[0.05] dark:bg-white/[0.03]">
      <div className="max-w-full overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-100 dark:border-white/[0.05]">
            <tr>
              <th className="min-w-40 px-3 py-3 text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">Product</th>
              <th className="px-3 py-3 text-center text-theme-xs font-medium text-gray-500 dark:text-gray-400">Qty</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Extra</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">China</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Local</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Import Fee</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
            {rows.map(({ id, name, from, qty, line, extra, cs, fee, total: rowTotal }) => {
              return (
                <tr key={id}>
                  <td className="px-3 py-3 text-theme-sm font-medium text-gray-800 dark:text-white/90">
                    {name}
                    {from && <span className="block text-theme-xs font-normal text-success-700 dark:text-success-400">{from}</span>}
                    {line.ship < qty && <span className="block text-theme-xs font-normal text-gray-500 dark:text-gray-400">{[`ส่ง ${line.ship}`, line.hold && `🟠 ค้าง ${line.hold}`, line.refund && `🔴 คืนเงิน ${line.refund}`].filter(Boolean).join(" · ")}</span>}
                    {!!after?.[id]?.hold && <span className="block text-theme-xs font-normal text-warning-700 dark:text-orange-400">🟠 ค้างส่งหลังจ่าย {after[id].hold} ชิ้น</span>}
                    {!!after?.[id]?.refund && <span className="block text-theme-xs font-normal text-error-600">🔴 คืนเงินหลังจ่าย {after[id].refund} ชิ้น {baht(after[id].each * after[id].refund)} · {BILL2_REASONS[after[id].reason as Bill2Reason]}</span>}
                  </td>
                  <td className="px-3 py-3 text-center text-theme-sm text-gray-500 dark:text-gray-400">{qty}</td>
                  <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                    {extra > 0 ? `฿${extra.toLocaleString()}` : dash}
                  </td>
                  <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                    {cs > 0 ? `฿${cs.toLocaleString()}` : dash}
                  </td>
                  <td className="px-3 py-3 text-right text-theme-sm text-gray-300 dark:text-gray-700">—</td>
                  <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                    {fee > 0 ? `฿${fee.toLocaleString()}` : dash}
                  </td>
                  <td className="px-3 py-3 text-right text-theme-sm font-medium text-gray-800 dark:text-white/90">
                    {rowTotal > 0 ? `฿${rowTotal.toLocaleString()}` : dash}
                  </td>
                </tr>
              );
            })}
            {refund > 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-3 text-theme-sm text-gray-500 dark:text-gray-400">คืนเงินค่าสินค้า</td>
                <td className="whitespace-nowrap px-3 py-3 text-right text-theme-sm font-medium text-error-600">{baht(-refund)}</td>
              </tr>
            )}
            {gifts.map((g, i) => (
              <tr key={`gift${i}`}>
                <td colSpan={6} className="break-words px-3 py-3 text-theme-sm text-gray-500 dark:text-gray-400">{[`🟣 ของรางวัล · ${g.reason} × ${g.qty}`, g.from && `จากรอบ ${g.from}`, g.later && "ส่งพร้อมของรอบหน้า"].filter(Boolean).join(" · ")}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right text-theme-sm font-medium text-gray-800 dark:text-white/90">ฟรี</td>
              </tr>
            ))}
            {rewards.map((r, i) => (
              <tr key={i}>
                <td colSpan={6} className="break-words px-3 py-3 text-theme-sm text-gray-500 dark:text-gray-400">{r.type === "freeShipping" ? "🟣 ฟรีค่าส่งไทย" : `🏷️ ส่วนลด${r.reason && ` · ${r.reason}`}`}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right text-theme-sm font-medium text-gray-800 dark:text-white/90">{r.type === "freeShipping" ? "ฟรี" : baht(-r.amount)}</td>
              </tr>
            ))}
            <tr className="border-t border-gray-100 dark:border-white/[0.05] bg-gray-50 dark:bg-white/[0.02]">
              <td colSpan={2} className="px-3 py-3 text-theme-xs font-medium text-gray-500 dark:text-gray-400">Total</td>
              <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                {extras > 0 ? `฿${extras.toLocaleString()}` : dash}
              </td>
              <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                {(bill2.china_shipping ?? 0) > 0 ? `฿${Number(bill2.china_shipping).toLocaleString()}` : dash}
              </td>
              <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                {(bill2.local_shipping ?? 0) > 0 ? `฿${Number(bill2.local_shipping).toLocaleString()}` : dash}
              </td>
              <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                {(bill2.import_fee ?? 0) > 0 ? `฿${Number(bill2.import_fee).toLocaleString()}` : dash}
              </td>
              <td className="px-3 py-3 text-right text-theme-sm font-semibold text-gray-800 dark:text-white/90">
                {baht(Number(bill2.amount))}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// The order drawer (business-rules §4): right side on tablet/desktop, full screen on a phone. Money, the summary box,
// "ลูกค้าเห็น" and the history come from the server (GET /orders/{id} detail{}) — the same helper as the list.
export default function OrderDetails({ order, isOpen, onClose, onInvoice, onUpdateStatus, onPack, onExtraReviewed, onCancelBill, onRestoreBill, reloadKey = 0, onUnmerge, onOpenOrder, onRefundDone, onRefundAccount, onEditSaved, editOnOpen = false }: OrderDetailsProps) {
  const [loaded, setDetail] = useState<OrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [slip1, setSlip1] = useState<string | null>(null);
  const [slip2, setSlip2] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extraSlips, setExtraSlips] = useState<Record<string, string>>({});   // slips of a merge's bills that are not this order's own Bill 1 / Bill 2, by "order/bill"
  const [lightbox, setLightbox] = useState<OrderItem | null>(null);
  const [reVerifying, setReVerifying] = useState(false);
  const [reVerifyError, setReVerifyError] = useState<string | null>(null);
  const [review, setReview] = useState<{ action: "paid" | "reject"; bill: OrderExtraBill } | null>(null);

  const [showBill2, setShowBill2] = useState(false);
  const [editing, setEditing] = useState(false);

  const [editShippingOpen, setEditShippingOpen] = useState(false);
  const [shippingInput, setShippingInput] = useState({ name: "", phone: "", address: "" });
  const [savingShipping, setSavingShipping] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    setLoading(true);
    setLoadError(false);
    setDetail(null);
    setReVerifyError(null);
    setShowBill2(false);
    setEditing(false);
    setLightbox(null);
    getOrder(order.id)
      .then(d => {
        if (!d?.id) { setLoadError(true); return; }   // apiRequest does not throw on a 5xx: an error body has no id
        setDetail(d);
        if (editOnOpen && onEditSaved && d.detail?.can_edit) setEditing(true);
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [isOpen, order?.id, attempt, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps -- editOnOpen is read once per load

  // the last order's detail stays in state after close: never show it for another order (it flashed on reopen)
  const detail = loaded && loaded.id === order?.id ? loaded : null;
  const displayed = detail ?? order;
  const items: OrderItem[] = detail?.items ?? [];
  const meta = detail?.detail ?? null;
  const lines = meta?.merge && meta.bill_lines?.length ? meta.bill_lines : null;   // a merge's own bill list; every other order keeps its two bills as they were
  const extraKey = [
    ...(lines ?? []).flatMap(l => l.slip && !(l.slip.order_id === displayed?.id && l.slip.bill <= 2) ? [`${l.slip.order_id}/${l.slip.bill}`] : []),
    ...(meta?.extras ?? []).flatMap(b => b.slip ? [`${displayed?.id}/${b.n}`] : []),
  ].join(",");

  useEffect(() => {
    setExtraSlips({});
    if (!isOpen || !extraKey) return;
    let cancelled = false;
    const created: string[] = [];
    for (const k of extraKey.split(",")) {
      const [orderId, bill] = k.split("/").map(Number);
      getBillSlipObjectUrl(orderId, bill).then(url => {
        if (!url) return;
        if (cancelled) { URL.revokeObjectURL(url); return; }
        created.push(url);
        setExtraSlips(m => ({ ...m, [k]: url }));
      }).catch(err => console.error(`load slip ${k}`, err));
    }
    return () => { cancelled = true; for (const u of created) URL.revokeObjectURL(u); };
  }, [isOpen, extraKey]);

  useEffect(() => {
    if (!isOpen || !displayed) return;

    setSlip1(null);
    setSlip2(null);
    setPreviewUrl(null);

    let cancelled = false;
    const created: string[] = [];

    const load = async (bill: 1 | 2, setter: (u: string | null) => void) => {
      try {
        const url = await getBillSlipObjectUrl(displayed.id, bill);
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) created.push(url);
        setter(url);
      } catch (err) {
        console.error(`load slip ${bill}`, err);
      }
    };

    load(1, setSlip1);
    load(2, setSlip2);

    return () => {
      cancelled = true;
      for (const u of created) URL.revokeObjectURL(u);
    };
  }, [isOpen, displayed?.id]);

  // Esc closes the top-most layer only: lightbox → slip preview → (a <Modal> on top closes itself) → the drawer
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (lightbox) { setLightbox(null); return; }
      if (previewUrl) { setPreviewUrl(null); return; }
      if (document.querySelector(".modal")) return;
      if (editing) { setEditing(false); return; }
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, lightbox, previewUrl, editing, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = "unset"; };
  }, [isOpen]);

  const handleReVerify = async (bill: 1 | 2) => {
    if (!displayed) return;
    setReVerifying(true);
    setReVerifyError(null);
    try {
      const res = await reVerifySlip(displayed.id, bill);
      if (!res.success) throw new Error(res.message);
      // Reload order detail so bill status + summary update
      const fresh = await getOrder(displayed.id);
      setDetail(fresh);
    } catch (err: unknown) {
      const msg =
        (err as { message?: string })?.message ?? "เกิดข้อผิดพลาด กรุณาลองใหม่";
      setReVerifyError(msg);
    } finally {
      setReVerifying(false);
    }
  };

  const handleReview = async () => {
    if (!displayed || !review) return;
    const { action, bill } = review;
    setReview(null);
    setReVerifying(true);
    setReVerifyError(null);
    try {
      const res = await reviewExtraBill(displayed.id, bill.n, action);
      if ("success" in res) { setReVerifyError(res.message); setDetail(await getOrder(displayed.id)); return; }   // refused: somebody was faster
      setDetail(res);
      onExtraReviewed?.(`${bill.name}: ${action === "paid" ? "ยืนยันรับเงินแล้ว" : "สลิปไม่ผ่าน ลูกค้าส่งใหม่ได้"}`);
    } catch (err) {
      console.error("review extra bill", err);
      setReVerifyError("ทำรายการไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setReVerifying(false);
    }
  };

  const handleEditShipping = () => {
    if (!displayed || !displayed.shipping) return;
    setShippingInput({
      name: displayed.shipping.name || "",
      phone: displayed.shipping.phone || "",
      address: displayed.shipping.address || "",
    });
    setEditShippingOpen(true);
  };

  const handleSaveShipping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayed) return;
    setSavingShipping(true);
    try {
      await patchOrderShipping(displayed.id, shippingInput);
      const fresh = await getOrder(displayed.id);
      setDetail(fresh);
      setEditShippingOpen(false);
    } catch (err: any) {
      alert(err.message || "Failed to update shipping");
    } finally {
      setSavingShipping(false);
    }
  };

  if (!isOpen || !displayed) return null;

  const round = meta?.round ?? (order as Partial<OrderListRow> | null)?.list?.round ?? null;
  const cancelledAt = meta?.cancelled_at ?? null;
  const isMerged = displayed.status === "merged";   // its items and bills are on the main order: nothing here can be paid, edited, cancelled, packed or moved
  const editable = displayed.status !== "completed" && !isMerged;
  const merge = meta?.merge ?? null;
  const refunds = meta?.refunds ?? [];
  const toRefund = Math.round(refunds.reduce((s, r) => s + (r.state === "done" ? 0 : r.amount * 100), 0)) / 100;
  const packable = !displayed.nothing_to_ship && ((displayed.status === "paid-1" && !!displayed.is_rts) || displayed.status === "paid-2" || displayed.extra_pack === "pack");
  const canCancel = Boolean(onCancelBill && meta?.can_cancel);
  const canRestore = Boolean(onRestoreBill && meta?.can_restore);
  const canEditFlow = Boolean(onEditSaved && meta && !isMerged);
  const cancelWhy = onCancelBill && meta && !meta.can_cancel && (!merge || merge.can_unmerge) ? meta.cancel_block_reason : null;   // the main order of a merge: unmerge first (when it no longer can be, the unmerge reason says why) · extra Thai bills: take them back first
  const hasFooter = Boolean(onInvoice || onUpdateStatus || (onPack && packable) || canCancel || canRestore || canEditFlow);
  const billTarget = (): OrderBillTarget => ({
    id: displayed.id,
    username: displayed.customer.username ?? "",
    type: typeLabel(displayed.is_rts, round),
    total: meta?.total_amount ?? Number(displayed.total),
    paid: meta?.paid_amount ?? 0,
    restoreTo: meta?.status_before_cancel ? getOrderStatusDisplay({ ...displayed, status: meta.status_before_cancel }).text : undefined,
  });
  const itemDiscount = items.reduce((s, i) => s + Number(i.discount || 0), 0);   // WooCommerce coupons; Edit Bill discounts come in the bill's note
  const billLabel = (n: 1 | 2) => displayed.is_rts ? "Bill" : n === 1 ? "Bill 1 · บิลจีน" : "Bill 2 · บิลไทย";
  const slipOf = (s: { order_id: number; bill: number }) => s.order_id === displayed.id && s.bill <= 2 ? (s.bill === 1 ? slip1 : slip2) : extraSlips[`${s.order_id}/${s.bill}`] ?? null;
  // one row per bill: the merge's own list (labels, bills brought from other orders, "หักแล้ว") or the order's Bill 1 / Bill 2
  type BillRow = { key: string; n: number; label: string; state: OrderBillState; paidAt: string | null; note: string; amount: number; slip: string | null; reVerify: 1 | 2 | null; extra?: OrderExtraBill };
  const extraRows: BillRow[] = (meta?.extras ?? []).map(b => ({ key: `extra-${b.n}`, n: b.n, label: b.name, state: b.state, paidAt: b.paid_at, amount: b.amount,
    note: b.recalled ? " · ถูกดึงกลับระหว่างตรวจสลิป กรุณาตรวจว่าลูกค้าโอนแล้วหรือไม่" : ` · ของค้างจากรอบ ${b.from}${(b.gifts ?? []).map(g => ` · 🟣 ${g.reason} × ${g.qty}`).join("")}${b.sent_at ? " · ส่งแล้ว" : ""}`,
    slip: extraSlips[`${displayed.id}/${b.n}`] ?? null, reVerify: null, extra: b }));
  const ownRows: BillRow[] = !meta ? [] : lines
    ? lines.map((l, i) => ({ key: `${l.order_id}-${l.n}-${i}`, n: l.n, label: l.label, state: l.state, paidAt: l.paid_at, note: l.note ? ` · ${l.note}` : "", amount: l.amount,
        slip: l.slip ? slipOf(l.slip) : null, reVerify: l.state === "verify" && l.order_id === displayed.id && l.n <= 2 ? (l.n as 1 | 2) : null }))
    : meta.bills.map(b => ({ key: String(b.n), n: b.n, label: billLabel(b.n), state: b.state, paidAt: b.paid_at, amount: b.amount,
        note: [b.n === 1 && itemDiscount > 0 ? `ส่วนลด ${baht(itemDiscount)}` : "", b.note].filter(Boolean).map(t => ` · ${t}`).join(""),
        slip: b.n === 1 ? slip1 : slip2, reVerify: (b.n === 1 ? displayed.bill1 : displayed.bill2).status === "submitted" ? b.n : null }));
  const billRows = [...ownRows, ...extraRows];
  const lightboxImg = lightbox ? (lightbox.product.image?.large ?? lightbox.product.image?.full ?? lightbox.product.image?.medium ?? lightbox.product.image?.thumbnail ?? null) : null;

  const loadingOrError = loadError ? (
    <div className="space-y-2 py-4 text-center">
      <p className="text-sm text-error-600">โหลดรายละเอียดไม่สำเร็จ</p>
      <Button variant="outline" size="sm" onClick={() => setAttempt(a => a + 1)}>ลองใหม่</Button>
    </div>
  ) : (
    <p className="py-4 text-center text-sm text-gray-400">{loading ? "กำลังโหลด…" : "—"}</p>
  );

  const summary = meta?.box.kind === "refund" && toRefund > 0 ? { kind: "paid" as const, amount: 0 } : meta?.box;   // the customer owes nothing; what the shop owes has its own red box
  const box = summary ? SUMMARY_BOX[summary.kind] : null;
  const boxValue = !summary ? "" : summary.kind === "wait-bill2" ? "รอออก Bill 2" : summary.kind === "cancelled" ? "—" : baht(summary.amount ?? 0);

  return (
    <div className="fixed inset-0 z-99999 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/40" onClick={onClose} aria-hidden="true" data-testid="order-drawer-backdrop" />
      <aside role="dialog" aria-modal="true" aria-labelledby="order-drawer-title" className="relative flex h-full w-full flex-col bg-white shadow-theme-xl dark:bg-gray-900 md:max-w-xl lg:max-w-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-start gap-3 border-b border-gray-200 p-4 dark:border-gray-800 sm:p-6">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="order-drawer-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">{formatOrderNo(displayed.id)}</h2>
              <TypeChip rts={displayed.is_rts} round={round} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <OrderStatusBadge order={displayed} />
              {cancelledAt && <span className="text-theme-xs text-gray-500 dark:text-gray-400">ยกเลิกเมื่อ {fmtDateTime(cancelledAt)}</span>}
              {merge && <span data-merge-from className={`inline-flex items-center ${MERGE_CHIP}`}>🔗 รวมจาก {merge.sources.map(s => s.no).join(", ")}</span>}
            </div>
            {(displayed.linked_rts_order_id || displayed.parent_order_id) && (
              <p className="text-theme-xs text-gray-500 dark:text-gray-400">
                {displayed.linked_rts_order_id && <>RTS Order: {formatOrderNo(displayed.linked_rts_order_id)} </>}
                {displayed.parent_order_id && <>Order หลัก: {formatOrderNo(displayed.parent_order_id)}</>}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" title="ปิด" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white">
            <CloseIcon className="size-5" />
          </button>
        </div>

        {editing && detail && meta?.edit?.mode ? (
          <OrderBillEditor
            order={detail}
            onCancel={() => setEditing(false)}
            onSaved={fresh => { setDetail(fresh); setEditing(false); onEditSaved?.(fresh); }}
          />
        ) : <>
        {/* Body */}
        <div className="custom-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
          {meta?.merged_into && (
            <div data-merged-into className="flex flex-wrap items-center gap-x-3 rounded-lg border border-warning-200 bg-warning-50 px-4 py-1 text-sm text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400">
              <span>ออเดอร์นี้ถูกรวมแล้ว — ดูประวัติได้อย่างเดียว</span>
              <button type="button" onClick={() => onOpenOrder?.(meta.merged_into!.id)} className="inline-flex h-10 items-center font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400">รวมเข้ากับ {meta.merged_into.no}</button>
            </div>
          )}
          {refunds.map(r => {
            const target = { id: displayed.id, username: displayed.customer.username ?? "", refund: r };
            return (
              <div key={r.key} data-refund-state={r.state} className={`space-y-1 rounded-lg px-3 py-2.5 text-theme-xs ${r.state === "done" ? "bg-success-50 text-success-800 dark:bg-success-500/15 dark:text-success-400" : "bg-warning-50 text-warning-800 dark:bg-warning-500/15 dark:text-warning-400"}`}>
                <div className="flex items-center gap-2.5">
                  <p data-refund-note className="min-w-0 flex-1">{r.state === "done" ? "✓ โอนคืนลูกค้าแล้ว" : r.state === "ready" ? "รอโอนคืนลูกค้า" : "รอลูกค้าแจ้งเลขบัญชี"} <b>{baht(r.amount)}</b> · {r.cause}</p>
                  {r.state === "ready" && onRefundDone && <button type="button" className={REFUND_PRIMARY} onClick={() => onRefundDone(target)}>โอนคืนแล้ว</button>}
                  {r.state === "bank" && onRefundAccount && <button type="button" className={`${REFUND_LIGHT} border-gray-200 bg-white text-gray-800 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300`} onClick={() => onRefundAccount(target)}>กรอกบัญชีแทน</button>}
                </div>
                {r.account && (
                  <p data-refund-account className="break-words"><b>{r.account.no ?? "—"}</b> · {r.account.bank} · {r.account.name}{" "}
                    {r.state === "ready" && onRefundAccount && <button type="button" aria-label="แก้ไขบัญชีรับเงินคืน" className="h-10 px-1 text-brand-500 underline lg:h-auto dark:text-brand-400" onClick={() => onRefundAccount(target)}>แก้ไข</button>}
                  </p>
                )}
              </div>
            );
          })}
          <Section title="CUSTOMER">
            <dl className="grid grid-cols-3 gap-x-4 gap-y-2 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-700">
              {([
                ["Member no.", <b>{displayed.customer.username || "—"}</b>],
                ["ชื่อ", displayed.customer.name || "—"],
                ["โทร", displayed.customer.phone || "—"],
                ["อีเมล", displayed.customer.email || "—"],
                ["ลูกค้าเห็น", meta?.customer_sees ?? "…"],
                ["วันที่สั่งซื้อ", fmtDateTime(displayed.date)],
                ...(cancelledAt ? [["วันที่ยกเลิก", fmtDateTime(cancelledAt)]] : []),
              ] as [string, React.ReactNode][]).map(([k, v]) => (
                <div key={k} className="col-span-3 grid grid-cols-3 gap-x-4">
                  <dt className="text-gray-500 dark:text-gray-400">{k}</dt>
                  <dd className="col-span-2 break-words text-gray-800 dark:text-white/90">{v}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section
            title="SHIPPING"
            action={editable && (
              <button type="button" onClick={handleEditShipping} className={EDIT_ICON_BTN} aria-label="แก้ไขข้อมูลจัดส่ง" title="แก้ไขข้อมูลจัดส่ง">
                <PencilIcon className="size-4" />
              </button>
            )}
          >
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-700 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <p className="text-theme-xs text-gray-500 dark:text-gray-400">ที่อยู่จัดส่ง</p>
                {displayed.shipping && (displayed.shipping.name || displayed.shipping.address) ? (
                  <>
                    <p className="break-words font-medium text-gray-800 dark:text-white/90">{displayed.shipping.name}</p>
                    {displayed.shipping.phone && <p className="text-gray-600 dark:text-gray-400">{displayed.shipping.phone}</p>}
                    {displayed.shipping.address && <p className="whitespace-pre-line text-gray-600 dark:text-gray-400">{displayed.shipping.address}</p>}
                  </>
                ) : (
                  <p className="italic text-amber-500">รอข้อมูลจัดส่ง</p>
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-theme-xs text-gray-500 dark:text-gray-400">ที่อยู่ออกบิล</p>
                {displayed.billing.address
                  ? parseAddressLines(displayed.billing.address).map((line, i) => <p key={i} className="break-words text-gray-800 dark:text-white/90">{line}</p>)
                  : <p className="text-gray-400">—</p>}
                <p className="pt-2 text-theme-xs text-gray-500 dark:text-gray-400">ชำระด้วย</p>
                <p className="text-gray-800 dark:text-white/90">{PAYMENT_LABEL[displayed.payment_method] ?? displayed.payment_method}</p>
              </div>
            </div>
          </Section>

          <Section title="ORDER ITEMS" action={merge ? <span data-merge-items-chip className={MERGE_CHIP}>รวม {merge.group_size} ออเดอร์</span> : undefined}>
            {!detail ? loadingOrError : items.length === 0 ? (
              <p className="text-sm text-gray-400 dark:text-gray-500">ไม่มีรายการสินค้า</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
                {items.map(item => {
                  const thumb = item.product.image?.thumbnail ?? item.product.image?.medium ?? null;
                  const options = itemOptions(item);
                  return (
                    <li key={item.item_id} className={merge ? `flex items-center gap-3 border-l-3 p-3 ${item.from_order_no ? FROM_ROW : "border-l-transparent"}` : "flex items-center gap-3 p-3"} data-item={item.item_id}>
                      <button
                        type="button"
                        onClick={() => setLightbox(item)}
                        aria-label={`ดูรูป ${item.name}`}
                        title="ดูรูปสินค้า"
                        className="size-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-gray-200 bg-gray-100 transition hover:ring-2 hover:ring-brand-500 dark:border-gray-700 dark:bg-gray-800"
                      >
                        {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <span aria-hidden="true">🐱</span>}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-800 dark:text-white/90">{item.name}</p>
                        <p className="truncate text-theme-xs text-gray-500 dark:text-gray-400">{options || "—"}</p>
                        {item.from_order_no && <FromChip no={item.from_order_no} />}
                      </div>
                      <span className="shrink-0 text-sm text-gray-500 dark:text-gray-400">×{item.quantity}</span>
                      <span className="w-20 shrink-0 text-end text-sm font-semibold text-gray-800 dark:text-white/90">{baht(item.total)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title="BILLS">
            {!meta ? loadingOrError : (
              <div className="space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                {reVerifyError && <p className="rounded-lg bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400">{reVerifyError}</p>}
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {billRows.map(b => {
                    const st = BILL_STATE[b.state];
                    const slip = b.slip;
                    return (
                      <li key={b.key} data-bill={b.n} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-800 dark:text-white/90">{b.label}</p>
                          <p className="text-theme-xs text-gray-500 dark:text-gray-400">{b.state === "paid" && b.paidAt ? `จ่าย ${fmtDateTime(b.paidAt)}` : st.sub}{b.note}</p>
                          {slip && !b.extra && (
                            <div className="flex flex-wrap gap-x-4">
                              <button type="button" onClick={() => setPreviewUrl(slip)} className="h-10 text-sm text-brand-500 hover:text-brand-600">ดูสลิป</button>
                              {b.reVerify && (
                                <button type="button" onClick={() => handleReVerify(b.reVerify!)} disabled={reVerifying} className="h-10 text-sm text-amber-600 hover:underline disabled:opacity-50">
                                  {reVerifying ? "กำลังตรวจ…" : "ตรวจสลิปอีกครั้ง"}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        {st.chip && <Badge size="sm" color={st.color}>{st.chip}</Badge>}
                        <span className="w-20 shrink-0 text-end text-sm font-semibold text-gray-800 dark:text-white/90">{b.state === "none" ? "—" : baht(b.amount)}</span>
                        {b.extra && (
                          <div className="flex w-full flex-wrap gap-x-4">
                            {slip && <button type="button" onClick={() => setPreviewUrl(slip)} className="h-10 text-sm text-brand-500 hover:text-brand-600">ดูสลิป</button>}
                            {onExtraReviewed && (b.state === "verify" || b.state === "pending") && (
                              <button type="button" onClick={() => setReview({ action: "paid", bill: b.extra! })} disabled={reVerifying} className="h-10 text-sm text-brand-500 hover:text-brand-600 disabled:opacity-50">ยืนยันรับเงิน</button>
                            )}
                            {onExtraReviewed && b.state === "verify" && (
                              <button type="button" onClick={() => setReview({ action: "reject", bill: b.extra! })} disabled={reVerifying} className="h-10 text-sm text-error-600 hover:text-error-700 disabled:opacity-50">สลิปไม่ผ่าน</button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {!displayed.is_rts && (
                  <div className="space-y-3">
                    <button type="button" onClick={() => setShowBill2(v => !v)} aria-expanded={showBill2} className="h-10 text-sm text-brand-500 hover:text-brand-600">
                      {showBill2 ? "ซ่อนรายละเอียด Bill 2 ▴" : "รายละเอียด Bill 2 ▾"}
                    </button>
                    {showBill2 && <Bill2ItemsTable items={items} bill2={displayed.bill2} />}
                  </div>
                )}

                <dl className="space-y-2 border-t border-gray-100 pt-4 text-sm dark:border-gray-800">
                  <div className="flex justify-between gap-4"><dt className="text-gray-500 dark:text-gray-400">ยอดทั้งหมด</dt><dd className="font-semibold text-gray-800 dark:text-white/90">{baht(meta.total_amount)}</dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-gray-500 dark:text-gray-400">จ่ายแล้ว</dt><dd className="font-semibold text-gray-800 dark:text-white/90">{baht(meta.paid_amount)}</dd></div>
                </dl>
                {box && (
                  <div data-summary-box={summary?.kind} className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-sm font-semibold ${box.cls}`}>
                    <span>{box.label}</span>
                    <span>{boxValue}</span>
                  </div>
                )}
                {toRefund > 0 && (
                  <div data-summary-box="refund" className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-sm font-semibold ${REFUND_BOX}`}>
                    <span>ต้องโอนคืนลูกค้า</span>
                    <span>{baht(toRefund)}</span>
                  </div>
                )}
              </div>
            )}
          </Section>

          {displayed.shipping?.tracking && displayed.shipping.tracking.length > 0 && (
            <TrackingCard tracking={displayed.shipping.tracking} />
          )}

          <Section title="ORDER HISTORY">
            {!meta ? loadingOrError : meta.history.length === 0 ? (
              <p className="text-sm text-gray-400">ยังไม่มีประวัติ</p>
            ) : (
              <ol className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                {meta.history.map((h, i) => (
                  <li key={`${h.id}-${i}`} className="flex gap-3">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="whitespace-pre-line break-words text-sm text-gray-800 dark:text-white/90">{h.text}</p>
                      <p className="text-theme-xs text-gray-500 dark:text-gray-400">{fmtDateTime(h.date)} · {h.by}{h.customer_note ? " · ส่งถึงลูกค้า" : ""}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>

        {/* Footer */}
        {hasFooter && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-gray-200 p-4 dark:border-gray-800 sm:px-6">
            {canCancel && <button type="button" className={`${RED_BUTTON} w-full sm:mr-auto sm:w-auto`} onClick={() => onCancelBill?.(billTarget())}>ยกเลิกบิล</button>}
            {canRestore && <Button size="sm" className="w-full sm:mr-auto sm:w-auto" onClick={() => onRestoreBill?.(billTarget())}>↺ กู้คืนบิล</Button>}
            {cancelWhy && <p id="order-cancel-why" className="w-full text-theme-xs text-gray-500 dark:text-gray-400">{cancelWhy}</p>}   {/* no cancel button here: the server says unmerge first */}
            {onUnmerge && merge && (
              <span className="flex w-full flex-col items-stretch gap-1 sm:mr-auto sm:w-auto sm:max-w-xs">
                <button type="button" disabled={!merge.can_unmerge} aria-describedby={merge.can_unmerge ? undefined : "order-unmerge-why"} className={UNMERGE_BUTTON}
                  onClick={() => onUnmerge({ id: displayed.id, username: displayed.customer.username ?? "", sources: merge.sources })}>ยกเลิกการรวม</button>
                {!merge.can_unmerge && merge.unmerge_block_reason && <span id="order-unmerge-why" className="text-theme-xs text-gray-500 dark:text-gray-400">{merge.unmerge_block_reason}</span>}
              </span>
            )}
            {onInvoice && <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => onInvoice(displayed)}>Invoice</Button>}
            {onUpdateStatus && !isMerged && <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => onUpdateStatus(displayed)}>Status</Button>}
            {onPack && packable && <Button size="sm" className="flex-1 sm:flex-none" onClick={() => onPack(displayed)}>Pack</Button>}
            {canEditFlow && meta && (
              <span className="flex flex-1 flex-col items-stretch gap-1 sm:flex-none">
                <Button size="sm" variant={meta.can_edit ? "primary" : "outline"} disabled={!meta.can_edit} onClick={() => setEditing(true)} aria-describedby={meta.can_edit ? undefined : "order-edit-why"}>✎ Edit</Button>
                {!meta.can_edit && meta.edit_block_reason && <span id="order-edit-why" className="text-theme-xs text-gray-500 dark:text-gray-400">{meta.edit_block_reason}</span>}
              </span>
            )}
          </div>
        )}
        </>}
      </aside>

      {lightbox && createPortal(
        <div className="fixed inset-0 z-99999 flex items-center justify-center bg-gray-900/80 p-4" onClick={() => setLightbox(null)} data-testid="lightbox-backdrop">
          <figure role="dialog" aria-modal="true" aria-label={lightbox.name} onClick={e => e.stopPropagation()} className="relative w-full max-w-lg overflow-hidden rounded-2xl bg-white dark:bg-gray-900">
            <button type="button" onClick={() => setLightbox(null)} aria-label="ปิดรูป" title="ปิด" className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full bg-white/90 text-gray-600 shadow-theme-xs hover:text-gray-900 dark:bg-gray-800 dark:text-gray-300">
              <CloseIcon className="size-5" />
            </button>
            {lightboxImg
              ? <img src={lightboxImg} alt={lightbox.name} className="max-h-96 w-full bg-gray-100 object-contain dark:bg-gray-800" />
              : <div className="flex h-48 items-center justify-center bg-gray-100 text-sm text-gray-400 dark:bg-gray-800">ไม่มีรูปสินค้า</div>}
            <figcaption className="space-y-1 p-4 sm:p-6">
              <p className="font-semibold text-gray-800 dark:text-white/90">{lightbox.name}</p>
              {itemOptions(lightbox) && <p className="text-sm text-gray-500 dark:text-gray-400">{itemOptions(lightbox)}</p>}
              <p className="text-sm text-gray-700 dark:text-gray-300">จำนวน {lightbox.quantity} · ราคาต่อชิ้น {baht(lightbox.unit_price)}</p>
            </figcaption>
          </figure>
        </div>,
        document.body
      )}

      {previewUrl && createPortal(
        <div
          onClick={() => setPreviewUrl(null)}
          className="fixed inset-0 z-99999 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <img
            src={previewUrl}
            alt="Slip preview"
            className="max-h-full max-w-full object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setPreviewUrl(null)}
            className="absolute right-4 top-4 flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
            aria-label="Close preview"
          >
            <CloseIcon className="size-5" />
          </button>
        </div>,
        document.body
      )}

      <AlertModal
        isOpen={review !== null}
        onClose={() => setReview(null)}
        title={review?.action === "paid" ? "ยืนยันว่าได้รับเงินแล้ว?" : "สลิปไม่ผ่าน?"}
        message={review ? `${review.bill.name} · ${baht(review.bill.amount)} · ${review.action === "paid" ? "บิลจะเป็นชำระแล้ว แก้กลับไม่ได้ และของจะเข้าคิวแพ็ค" : "สลิปนี้จะถูกลบ และลูกค้าส่งสลิปใหม่ได้"}` : ""}
        confirmLabel={review?.action === "paid" ? "ยืนยันรับเงิน" : "สลิปไม่ผ่าน"}
        cancelLabel="ยกเลิก"
        onConfirm={() => void handleReview()}
      />

      {/* Edit Shipping Modal */}
      <Modal isOpen={editShippingOpen} onClose={() => !savingShipping && setEditShippingOpen(false)} className="max-w-md w-full">
        <form onSubmit={handleSaveShipping} className="flex flex-col bg-white dark:bg-gray-900 rounded-xl">
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 px-5 py-4">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">แก้ไขข้อมูลจัดส่ง</h3>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">ชื่อผู้รับ</label>
              <input
                type="text"
                required
                value={shippingInput.name}
                onChange={e => setShippingInput(s => ({ ...s, name: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 outline-none transition"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">เบอร์โทรศัพท์</label>
              <input
                type="tel"
                required
                value={shippingInput.phone}
                onChange={e => setShippingInput(s => ({ ...s, phone: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 outline-none transition"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">ที่อยู่จัดส่ง</label>
              <textarea
                required
                rows={3}
                value={shippingInput.address}
                onChange={e => setShippingInput(s => ({ ...s, address: e.target.value }))}
                className="w-full py-2 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 outline-none transition resize-none custom-scrollbar"
              ></textarea>
            </div>
          </div>
          <div className="border-t border-gray-100 dark:border-gray-800 p-5 flex gap-3 bg-gray-50 dark:bg-gray-800/50 rounded-b-xl">
            <button
              type="button"
              onClick={() => setEditShippingOpen(false)}
              disabled={savingShipping}
              className="flex-1 px-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={savingShipping}
              className="flex-1 px-4 py-2 bg-brand-500 text-white rounded-lg hover:bg-brand-600 transition flex items-center justify-center"
            >
              {savingShipping ? (
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                "บันทึกข้อมูล"
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
