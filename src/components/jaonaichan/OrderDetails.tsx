import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Modal } from "../ui/modal";
import Badge, { BadgeColor } from "../ui/badge/Badge";
import Button from "../ui/button/Button";
import { Order, OrderBillState, OrderDetailResponse, OrderItem, OrderItemEdit, OrderListRow, OrderSummaryBoxKind } from "../../interfaces/order.jaonaichan";
import { getBillSlipObjectUrl, getOrder, patchBill1, patchBill2, patchOrderItems, patchOrderShipping, reVerifySlip } from "../../services/jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import OrderStatusBadge from "./OrderStatusBadge";
import { TypeChip, typeLabel } from "./OrderListTable";
import { getOrderStatusDisplay } from "../../config/orderStatus.jaonaichan";
import { OrderBillTarget, RED_BUTTON } from "./OrderBillDialog";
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
  // ยกเลิกบิล / ↺ กู้คืนบิล (business-rules §5): the page opens its confirm dialog; shown only when the server says can_cancel / can_restore
  onCancelBill?: (t: OrderBillTarget) => void;
  onRestoreBill?: (t: OrderBillTarget) => void;
  reloadKey?: number;   // bump to reload the detail (after a cancel / restore)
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
const fmtDateTime = (s?: string | null): string => {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : "—";
};
const baht = (n: number | string) => `฿${Number(n).toLocaleString()}`;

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
};

// business-rules §4: ONE coloured box under ยอดทั้งหมด / จ่ายแล้ว
const MUTED_BOX = "border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-300";
const SUMMARY_BOX: Record<OrderSummaryBoxKind, { label: string; cls: string }> = {
  due:          { label: "ต้องชำระเพิ่ม", cls: "border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400" },
  verify:       { label: "รอตรวจสลิป", cls: "border-blue-light-200 bg-blue-light-50 text-blue-light-700 dark:border-blue-light-500/30 dark:bg-blue-light-500/15 dark:text-blue-light-400" },
  paid:         { label: "ชำระครบแล้ว", cls: "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/15 dark:text-success-400" },
  draft:        { label: "Bill 2 ยังเป็นร่าง (ลูกค้ายังไม่เห็น)", cls: MUTED_BOX },
  "wait-bill2": { label: "ต้องชำระเพิ่ม", cls: MUTED_BOX },
  cancelled:    { label: "ยกเลิกบิลแล้ว", cls: MUTED_BOX },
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
  const upMap: Record<number, number> = bill2.unit_prices ?? {};
  const csMap: Record<number, number> = bill2.china_shipping_by_product ?? {};
  const ifMap: Record<number, number> = bill2.import_fee_by_product ?? {};

  const hasData = items.some(i => {
    const pid = i.product.id;
    return (upMap[pid] ?? 0) + (csMap[pid] ?? 0) + (ifMap[pid] ?? 0) > 0;
  }) || (bill2.local_shipping ?? 0) > 0;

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
              <th className="px-3 py-3 text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">Product</th>
              <th className="px-3 py-3 text-center text-theme-xs font-medium text-gray-500 dark:text-gray-400">Qty</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Unit Price</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">China</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Local</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Import Fee</th>
              <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
            {items.map(item => {
              const pid = item.product.id;
              const up = upMap[pid] ?? 0;
              const cs = csMap[pid] ?? 0;
              const fee = ifMap[pid] ?? 0;
              const rowTotal = up + cs + fee;
              return (
                <tr key={item.item_id}>
                  <td className="px-3 py-3 text-theme-sm font-medium text-gray-800 dark:text-white/90">{item.name}</td>
                  <td className="px-3 py-3 text-center text-theme-sm text-gray-500 dark:text-gray-400">{item.quantity}</td>
                  <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                    {up > 0 ? `฿${up.toLocaleString()}` : dash}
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
            <tr className="border-t border-gray-100 dark:border-white/[0.05] bg-gray-50 dark:bg-white/[0.02]">
              <td colSpan={2} className="px-3 py-3 text-theme-xs font-medium text-gray-500 dark:text-gray-400">Total</td>
              <td className="px-3 py-3 text-right text-theme-sm text-gray-500 dark:text-gray-400">
                {Object.values(upMap).reduce((s, v) => s + v, 0) > 0
                  ? `฿${Object.values(upMap).reduce((s, v) => s + v, 0).toLocaleString()}` : dash}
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
                ฿{Number(bill2.amount).toLocaleString()}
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
export default function OrderDetails({ order, isOpen, onClose, onInvoice, onUpdateStatus, onPack, onCancelBill, onRestoreBill, reloadKey = 0 }: OrderDetailsProps) {
  const [loaded, setDetail] = useState<OrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [slip1, setSlip1] = useState<string | null>(null);
  const [slip2, setSlip2] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<OrderItem | null>(null);
  const [reVerifying, setReVerifying] = useState(false);
  const [reVerifyError, setReVerifyError] = useState<string | null>(null);

  const [editItemsMode, setEditItemsMode] = useState(false);
  const [editItems, setEditItems] = useState<OrderItemEdit[]>([]);
  const [newItemRow, setNewItemRow] = useState({ name: "", quantity: 1, unit_price: 0 });
  const [savingItems, setSavingItems] = useState(false);
  const [saveItemsError, setSaveItemsError] = useState<string | null>(null);

  type Bill2EditRow = { productId: number; itemId: number; name: string; quantity: number; unitPrice: number; cs: number; fee: number };
  const [showBill2, setShowBill2] = useState(false);
  const [editBill2Mode, setEditBill2Mode] = useState(false);
  const [editBill2Items, setEditBill2Items] = useState<Bill2EditRow[]>([]);
  const [editBill2LocalShipping, setEditBill2LocalShipping] = useState(0);
  const [savingBill2, setSavingBill2] = useState(false);
  const [saveBill2Error, setSaveBill2Error] = useState<string | null>(null);

  const [editShippingOpen, setEditShippingOpen] = useState(false);
  const [shippingInput, setShippingInput] = useState({ name: "", phone: "", address: "" });
  const [savingShipping, setSavingShipping] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    setLoading(true);
    setLoadError(false);
    setDetail(null);
    setReVerifyError(null);
    setEditItemsMode(false);
    setShowBill2(false);
    setEditBill2Mode(false);
    setLightbox(null);
    getOrder(order.id)
      .then(d => { if (d?.id) setDetail(d); else setLoadError(true); })   // apiRequest does not throw on a 5xx: an error body has no id
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [isOpen, order?.id, attempt, reloadKey]);

  // the last order's detail stays in state after close: never show it for another order (it flashed on reopen)
  const detail = loaded && loaded.id === order?.id ? loaded : null;
  const displayed = detail ?? order;
  const items: OrderItem[] = detail?.items ?? [];
  const meta = detail?.detail ?? null;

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
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, lightbox, previewUrl, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = "unset"; };
  }, [isOpen]);

  const startEditItems = () => {
    setEditItems(items.map(i => ({ item_id: i.item_id, name: i.name, quantity: i.quantity, unit_price: Number(i.unit_price) })));
    setNewItemRow({ name: "", quantity: 1, unit_price: 0 });
    setSaveItemsError(null);
    setEditItemsMode(true);
  };

  const editItemsTotal = () => {
    const base = editItems.reduce((s, i) => s + i.quantity * i.unit_price, 0);
    const extra = newItemRow.name.trim() ? newItemRow.quantity * newItemRow.unit_price : 0;
    return base + extra;
  };

  const syncBillToTotal = async (before: Order | OrderDetailResponse, newTotal: number) => {
    if (Number(before.total) === newTotal) return;
    const bill1Paid = before.bill1.status === "paid";
    if (before.is_rts || !bill1Paid) {
      await patchBill1(before.id, newTotal);
    } else {
      await patchBill2(before.id, newTotal - Number(before.bill1.amount));
    }
  };

  const handleSaveItems = async () => {
    if (!displayed) return;
    setSavingItems(true);
    setSaveItemsError(null);
    try {
      const all: OrderItemEdit[] = newItemRow.name.trim()
        ? [...editItems, { name: newItemRow.name, quantity: newItemRow.quantity, unit_price: newItemRow.unit_price }]
        : editItems;
      const res = await patchOrderItems(displayed.id, all);
      await syncBillToTotal(displayed, Number(res.data.total));
      const fresh = await getOrder(displayed.id);
      setDetail(fresh);
      setEditItemsMode(false);
    } catch (err: unknown) {
      setSaveItemsError((err as { message?: string })?.message ?? "เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSavingItems(false);
    }
  };

  const startEditBill2 = () => {
    if (!displayed) return;
    const upMap = displayed.bill2.unit_prices ?? {};
    const csMap = displayed.bill2.china_shipping_by_product ?? {};
    const ifMap = displayed.bill2.import_fee_by_product ?? {};
    setEditBill2Items(items.map(i => ({
      productId: i.product.id,
      itemId: i.item_id,
      name: i.name,
      quantity: i.quantity,
      unitPrice: upMap[i.product.id] ?? 0,
      cs: csMap[i.product.id] ?? 0,
      fee: ifMap[i.product.id] ?? 0,
    })));
    setEditBill2LocalShipping(Number(displayed.bill2.local_shipping ?? 0));
    setSaveBill2Error(null);
    setEditBill2Mode(true);
  };

  const editBill2Total = () =>
    editBill2Items.reduce((s, r) => s + r.unitPrice + r.cs + r.fee, 0) + editBill2LocalShipping;

  const handleSaveBill2 = async () => {
    if (!displayed) return;
    setSavingBill2(true);
    setSaveBill2Error(null);
    try {
      const upMap: Record<number, number> = {};
      const csMap: Record<number, number> = {};
      const ifMap: Record<number, number> = {};
      for (const row of editBill2Items) {
        upMap[row.productId] = row.unitPrice;
        csMap[row.productId] = row.cs;
        ifMap[row.productId] = row.fee;
      }
      const newAmount = editBill2Total();
      await patchBill2(displayed.id, newAmount, undefined, undefined, upMap, undefined, csMap, ifMap, editBill2LocalShipping);
      const fresh = await getOrder(displayed.id);
      setDetail(fresh);
      setEditBill2Mode(false);
    } catch (err: unknown) {
      setSaveBill2Error((err as { message?: string })?.message ?? "เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSavingBill2(false);
    }
  };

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
  const editable = displayed.status !== "completed";
  const packable = (displayed.status === "paid-1" && !!displayed.is_rts) || displayed.status === "paid-2";
  const canCancel = Boolean(onCancelBill && meta?.can_cancel);
  const canRestore = Boolean(onRestoreBill && meta?.can_restore);
  const hasFooter = Boolean(onInvoice || onUpdateStatus || (onPack && packable) || canCancel || canRestore);
  const billTarget = (): OrderBillTarget => ({
    id: displayed.id,
    username: displayed.customer.username ?? "",
    type: typeLabel(displayed.is_rts, round),
    total: meta?.total_amount ?? Number(displayed.total),
    paid: meta?.paid_amount ?? 0,
    restoreTo: meta?.status_before_cancel ? getOrderStatusDisplay({ ...displayed, status: meta.status_before_cancel }).text : undefined,
  });
  const itemDiscount = items.reduce((s, i) => s + Number(i.discount || 0), 0);
  const billLabel = (n: 1 | 2) => displayed.is_rts ? "Bill" : n === 1 ? "Bill 1 · บิลจีน" : "Bill 2 · บิลไทย";
  const lightboxImg = lightbox ? (lightbox.product.image?.large ?? lightbox.product.image?.full ?? lightbox.product.image?.medium ?? lightbox.product.image?.thumbnail ?? null) : null;

  const loadingOrError = loadError ? (
    <div className="space-y-2 py-4 text-center">
      <p className="text-sm text-error-600">โหลดรายละเอียดไม่สำเร็จ</p>
      <Button variant="outline" size="sm" onClick={() => setAttempt(a => a + 1)}>ลองใหม่</Button>
    </div>
  ) : (
    <p className="py-4 text-center text-sm text-gray-400">{loading ? "กำลังโหลด…" : "—"}</p>
  );

  const box = meta ? SUMMARY_BOX[meta.box.kind] : null;
  const boxValue = !meta ? "" : meta.box.kind === "wait-bill2" ? "รอออก Bill 2" : meta.box.kind === "cancelled" ? "—" : baht(meta.box.amount ?? 0);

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

        {/* Body */}
        <div className="custom-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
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

          <Section
            title="ORDER ITEMS"
            action={detail && editable && !editItemsMode && (
              <button type="button" onClick={startEditItems} className={EDIT_ICON_BTN} aria-label="แก้ไขรายการสินค้า" title="แก้ไขรายการสินค้า">
                <PencilIcon className="size-4" />
              </button>
            )}
          >
            {editItemsMode ? (
              <div className="space-y-3">
                <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-800">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400">สินค้า</th>
                        <th className="w-20 px-3 py-2 text-center text-xs font-medium text-gray-500 dark:text-gray-400">จำนวน</th>
                        <th className="w-28 px-3 py-2 text-right text-xs font-medium text-gray-500 dark:text-gray-400">ราคา/ชิ้น</th>
                        <th className="w-24 px-3 py-2 text-right text-xs font-medium text-gray-500 dark:text-gray-400">รวม</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {editItems.map((item, i) => (
                        <tr key={i} className="bg-white dark:bg-gray-900">
                          <td className="px-3 py-2 text-xs text-gray-800 dark:text-white/90">{item.name}</td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={1}
                              aria-label={`จำนวน ${item.name}`}
                              value={item.quantity}
                              onChange={e => setEditItems(prev => prev.map((x, j) => j === i ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x))}
                              className="h-10 w-full rounded border border-gray-200 bg-white text-center text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min={0}
                              step={0.01}
                              aria-label={`ราคาต่อชิ้น ${item.name}`}
                              value={item.unit_price}
                              onChange={e => setEditItems(prev => prev.map((x, j) => j === i ? { ...x, unit_price: Number(e.target.value) } : x))}
                              className="h-10 w-full rounded border border-gray-200 bg-white px-2 text-right text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                            />
                          </td>
                          <td className="px-3 py-2 text-right text-xs font-medium text-gray-800 dark:text-white/90">
                            ฿{(item.quantity * item.unit_price).toLocaleString()}
                          </td>
                          <td className="px-1 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => setEditItems(prev => prev.filter((_, j) => j !== i))}
                              className="flex size-10 items-center justify-center text-base leading-none text-gray-400 transition hover:text-red-500 dark:text-gray-600 dark:hover:text-red-400"
                              aria-label={`ลบ ${item.name}`}
                              title="ลบรายการ"
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      ))}
                      {/* Add row */}
                      <tr className="bg-gray-50 dark:bg-gray-800/50">
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            placeholder="ชื่อสินค้าใหม่"
                            value={newItemRow.name}
                            onChange={e => setNewItemRow(r => ({ ...r, name: e.target.value }))}
                            className="h-10 w-full rounded border border-gray-200 bg-white px-2 text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={1}
                            aria-label="จำนวน สินค้าใหม่"
                            value={newItemRow.quantity}
                            onChange={e => setNewItemRow(r => ({ ...r, quantity: Math.max(1, Number(e.target.value)) }))}
                            className="h-10 w-full rounded border border-gray-200 bg-white text-center text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            step={0.01}
                            aria-label="ราคาต่อชิ้น สินค้าใหม่"
                            value={newItemRow.unit_price}
                            onChange={e => setNewItemRow(r => ({ ...r, unit_price: Number(e.target.value) }))}
                            className="h-10 w-full rounded border border-gray-200 bg-white px-2 text-right text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2 text-right text-xs text-gray-400">
                          {newItemRow.name.trim() ? `฿${(newItemRow.quantity * newItemRow.unit_price).toLocaleString()}` : "—"}
                        </td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-right text-sm font-semibold text-gray-800 dark:text-white">ยอดรวมใหม่: ฿{editItemsTotal().toLocaleString()}</p>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {saveItemsError && <p className="w-full text-sm text-error-600 sm:w-auto">{saveItemsError}</p>}
                  <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => setEditItemsMode(false)} disabled={savingItems}>ยกเลิก</Button>
                  <Button size="sm" className="flex-1 sm:flex-none" onClick={handleSaveItems} disabled={savingItems}>{savingItems ? "กำลังบันทึก…" : "บันทึก"}</Button>
                </div>
              </div>
            ) : !detail ? loadingOrError : items.length === 0 ? (
              <p className="text-sm text-gray-400 dark:text-gray-500">ไม่มีรายการสินค้า</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
                {items.map(item => {
                  const thumb = item.product.image?.thumbnail ?? item.product.image?.medium ?? null;
                  const options = itemOptions(item);
                  return (
                    <li key={item.item_id} className="flex items-center gap-3 p-3" data-item={item.item_id}>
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
                  {meta.bills.map(b => {
                    const st = BILL_STATE[b.state];
                    const slip = b.n === 1 ? slip1 : slip2;
                    const raw = (b.n === 1 ? displayed.bill1 : displayed.bill2).status;
                    const note = b.n === 1 && itemDiscount > 0 ? ` · ส่วนลด ${baht(itemDiscount)}` : "";
                    return (
                      <li key={b.n} data-bill={b.n} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-800 dark:text-white/90">{billLabel(b.n)}</p>
                          <p className="text-theme-xs text-gray-500 dark:text-gray-400">{b.state === "paid" && b.paid_at ? `จ่าย ${fmtDateTime(b.paid_at)}` : st.sub}{note}</p>
                          {slip && (
                            <div className="flex flex-wrap gap-x-4">
                              <button type="button" onClick={() => setPreviewUrl(slip)} className="h-10 text-sm text-brand-500 hover:text-brand-600">ดูสลิป</button>
                              {raw === "submitted" && (
                                <button type="button" onClick={() => handleReVerify(b.n)} disabled={reVerifying} className="h-10 text-sm text-amber-600 hover:underline disabled:opacity-50">
                                  {reVerifying ? "กำลังตรวจ…" : "ตรวจสลิปอีกครั้ง"}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        {st.chip && <Badge size="sm" color={st.color}>{st.chip}</Badge>}
                        <span className="w-20 shrink-0 text-end text-sm font-semibold text-gray-800 dark:text-white/90">{b.state === "none" ? "—" : baht(b.amount)}</span>
                      </li>
                    );
                  })}
                </ul>

                {!displayed.is_rts && (
                  <div className="space-y-3">
                    <button type="button" onClick={() => { setShowBill2(v => !v); setEditBill2Mode(false); }} aria-expanded={showBill2} className="h-10 text-sm text-brand-500 hover:text-brand-600">
                      {showBill2 ? "ซ่อนรายละเอียด Bill 2 ▴" : "รายละเอียด Bill 2 ▾"}
                    </button>
                    {showBill2 && (editBill2Mode ? (
                      <div className="space-y-3">
                        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/[0.05] dark:bg-white/[0.03]">
                          <table className="w-full">
                            <thead className="border-b border-gray-100 dark:border-white/[0.05]">
                              <tr>
                                <th className="px-3 py-3 text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">Product</th>
                                <th className="px-3 py-3 text-center text-theme-xs font-medium text-gray-500 dark:text-gray-400">Qty</th>
                                <th className="w-24 px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Unit Price</th>
                                <th className="w-24 px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">China</th>
                                <th className="w-24 px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Local</th>
                                <th className="w-24 px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Import Fee</th>
                                <th className="px-3 py-3 text-right text-theme-xs font-medium text-gray-500 dark:text-gray-400">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                              {editBill2Items.map((row, i) => (
                                <tr key={row.itemId}>
                                  <td className="px-3 py-3 text-theme-sm text-gray-800 dark:text-white/90">{row.name}</td>
                                  <td className="px-3 py-3 text-center text-theme-sm text-gray-500 dark:text-gray-400">{row.quantity}</td>
                                  {(["unitPrice", "cs"] as const).map(k => (
                                    <td key={k} className="px-3 py-2">
                                      <input
                                        type="number"
                                        min={0}
                                        step={0.01}
                                        aria-label={`${k === "unitPrice" ? "Unit Price" : "China"} ${row.name}`}
                                        value={row[k]}
                                        onChange={e => setEditBill2Items(prev => prev.map((x, j) => j === i ? { ...x, [k]: Number(e.target.value) } : x))}
                                        className="h-10 w-full rounded border border-gray-200 bg-white px-2 text-right text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                                      />
                                    </td>
                                  ))}
                                  <td className="px-3 py-2 text-right text-xs text-gray-300 dark:text-gray-700">—</td>
                                  <td className="px-3 py-2">
                                    <input
                                      type="number"
                                      min={0}
                                      step={0.01}
                                      aria-label={`Import Fee ${row.name}`}
                                      value={row.fee}
                                      onChange={e => setEditBill2Items(prev => prev.map((x, j) => j === i ? { ...x, fee: Number(e.target.value) } : x))}
                                      className="h-10 w-full rounded border border-gray-200 bg-white px-2 text-right text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                                    />
                                  </td>
                                  <td className="px-3 py-2 text-right text-xs font-medium text-gray-800 dark:text-white/90">
                                    ฿{(row.unitPrice + row.cs + row.fee).toLocaleString()}
                                  </td>
                                </tr>
                              ))}
                              <tr className="border-t border-gray-100 bg-gray-50 dark:border-white/[0.05] dark:bg-white/[0.02]">
                                <td colSpan={2} className="px-3 py-2 text-theme-xs font-medium text-gray-500 dark:text-gray-400">Total</td>
                                <td className="px-3 py-2 text-right text-xs text-gray-300 dark:text-gray-700">—</td>
                                <td className="px-3 py-2 text-right text-xs text-gray-300 dark:text-gray-700">—</td>
                                <td className="px-3 py-2">
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    aria-label="Local Shipping"
                                    value={editBill2LocalShipping}
                                    onChange={e => setEditBill2LocalShipping(Number(e.target.value))}
                                    className="h-10 w-full rounded border border-gray-200 bg-white px-2 text-right text-xs text-gray-900 outline-none focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                                  />
                                </td>
                                <td className="px-3 py-2 text-right text-xs text-gray-300 dark:text-gray-700">—</td>
                                <td className="px-3 py-2 text-right text-xs font-medium text-gray-800 dark:text-white/90">
                                  ฿{editBill2Total().toLocaleString()}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        <p className="text-right text-sm font-semibold text-gray-800 dark:text-white">New total: ฿{editBill2Total().toLocaleString()}</p>
                        <div className="flex flex-wrap items-center justify-end gap-3">
                          {saveBill2Error && <p className="w-full text-sm text-error-600 sm:w-auto">{saveBill2Error}</p>}
                          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => setEditBill2Mode(false)} disabled={savingBill2}>ยกเลิก</Button>
                          <Button size="sm" className="flex-1 sm:flex-none" onClick={handleSaveBill2} disabled={savingBill2}>{savingBill2 ? "กำลังบันทึก…" : "บันทึก"}</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <Bill2ItemsTable items={items} bill2={displayed.bill2} />
                        {editable && (
                          <Button variant="outline" size="sm" startIcon={<PencilIcon className="size-4" />} onClick={startEditBill2}>แก้ไข Bill 2</Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <dl className="space-y-2 border-t border-gray-100 pt-4 text-sm dark:border-gray-800">
                  <div className="flex justify-between gap-4"><dt className="text-gray-500 dark:text-gray-400">ยอดทั้งหมด</dt><dd className="font-semibold text-gray-800 dark:text-white/90">{baht(meta.total_amount)}</dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-gray-500 dark:text-gray-400">จ่ายแล้ว</dt><dd className="font-semibold text-gray-800 dark:text-white/90">{baht(meta.paid_amount)}</dd></div>
                </dl>
                {box && (
                  <div data-summary-box={meta.box.kind} className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-sm font-semibold ${box.cls}`}>
                    <span>{box.label}</span>
                    <span>{boxValue}</span>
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
            {onInvoice && <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => onInvoice(displayed)}>Invoice</Button>}
            {onUpdateStatus && <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => onUpdateStatus(displayed)}>Status</Button>}
            {onPack && packable && <Button size="sm" className="flex-1 sm:flex-none" onClick={() => onPack(displayed)}>Pack</Button>}
          </div>
        )}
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
