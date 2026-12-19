import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import type { OrderDetailResponse, OrderDiscountType, OrderEditDryRun, OrderEditProduct, OrderEditRequest, OrderEditSaved } from "../../interfaces/order.jaonaichan";
import { getOrderEditProducts, postOrderEditBill } from "../../services/jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import { FromChip } from "./MergeChips";

// Edit Bill (business-rules §5A): the drawer's edit mode — body + footer of the drawer, then a confirm dialog.
// The page only shows numbers; the server checks everything again and computes the saved amounts (POST /orders/{id}/edit-bill).

interface Row {
  key: string;
  item_id?: number;          // already on the order
  product_id: number;
  name: string;
  options: string;
  thumb: string | null;
  qty: number;
  price: number;
  max: number | null;        // RTS stock limit; null = no limit
  origQty: number;           // 0 = added now
  origPrice: number | null;
  from?: string | null;      // main order of a merge: the order this row came from ("+ จาก ORD-…")
}

interface Props {
  order: OrderDetailResponse;
  onCancel: () => void;
  onSaved: (fresh: OrderEditSaved) => void;
}

const fmt = (n: number) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
const baht = (n: number) => `${n < 0 ? "−" : ""}฿${fmt(Math.abs(n))}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

const FIELD = "h-10 rounded-lg border border-gray-300 bg-transparent text-sm text-gray-800 outline-none focus:border-brand-300 focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";
const INPUT = `${FIELD} px-3`;
const STEP_BTN = "flex size-10 items-center justify-center text-gray-600 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/[0.06]";
const NOTE = "rounded-lg border px-4 py-3 text-sm";
const NOTE_INFO = `${NOTE} border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-300`;
const NOTE_WARN = `${NOTE} border-warning-200 bg-warning-50 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400`;

export default function OrderBillEditor({ order, onCancel, onSaved }: Props) {
  const ed = order.detail!.edit;
  const bill2 = ed.mode === "bill2";
  const rts = Boolean(order.is_rts);
  const hasShipping = !bill2 && ed.shipping !== null && ed.shipping !== undefined;

  const initialRows = useMemo<Row[]>(() => order.items.map(i => {
    const stock = i.product.stock;
    const taken = ed.stock_reduced ? Number(ed.reduced?.[String(i.item_id)] ?? 0) : 0;
    return {
      key: `i${i.item_id}`,
      item_id: i.item_id,
      product_id: i.product.id,
      name: i.name,
      options: i.variation.filter(v => !v.key.startsWith("_")).map(v => v.value.replace(/<[^>]+>/g, "")).join(", "),
      thumb: i.product.image?.thumbnail ?? null,
      qty: i.quantity,
      price: Number(i.unit_price),
      max: rts && stock !== null ? Math.max(i.quantity, stock + taken) : null,   // = the server's limit
      origQty: i.quantity,
      origPrice: Number(i.unit_price),
      from: i.from_order_no,
    };
  }), [order, ed, rts]);

  const [rows, setRows] = useState<Row[]>(initialRows);
  const [discType, setDiscType] = useState<OrderDiscountType>(ed.discount?.type ?? "baht");
  const [discValue, setDiscValue] = useState(String(ed.discount?.value ?? 0));
  const [discNote, setDiscNote] = useState(ed.discount?.note ?? "");
  const [ship, setShip] = useState(String(ed.shipping ?? 0));
  const [adj, setAdj] = useState(String(ed.adjustment?.amount ?? 0));
  const [reason, setReason] = useState(ed.adjustment?.reason ?? "");

  const [catalogue, setCatalogue] = useState<OrderEditProduct[] | null>(null);
  const [catalogueError, setCatalogueError] = useState(false);
  const [query, setQuery] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<OrderEditDryRun | null>(null);

  // ---- numbers (the server's formula: business-rules §5A)
  const goods = r2(rows.reduce((s, r) => s + r2(r.qty * r.price), 0));
  const dv = num(discValue);
  const disc = discType === "percent" ? Math.round(goods * dv / 100) : dv;
  const shipN = hasShipping ? num(ship) : 0;
  const adjN = num(adj);
  const total = bill2 ? r2((ed.bill2_base ?? 0) + adjN) : r2(goods - disc + shipN + adjN + (ed.other_fees ?? 0));
  const old = ed.total ?? 0;
  const diff = r2(total - old);

  const why = (() => {
    if (!Number.isFinite(adjN)) return "ปรับยอดต้องเป็นตัวเลข";
    if (adjN !== 0 && !reason.trim()) return "ใส่เหตุผลของการปรับยอด";
    if (bill2) return total < 0 ? "ยอด Bill 2 ติดลบไม่ได้" : null;
    if (!rows.length) return "ต้องมีสินค้าอย่างน้อย 1 รายการ";
    if (rows.some(r => !Number.isInteger(r.qty) || r.qty < 1)) return "จำนวนต้องเป็นจำนวนเต็มอย่างน้อย 1";
    const over = rows.find(r => r.max !== null && r.qty > r.origQty && r.qty > r.max);
    if (over) return `${over.name} เกินสต็อก (ใส่ได้สูงสุด ${over.max})`;
    if (rows.some(r => !Number.isFinite(r.price) || r.price < 0)) return "ราคาต้องไม่ติดลบ";
    if (!Number.isFinite(dv) || dv < 0) return "ส่วนลดต้องไม่ติดลบ";
    if (discType === "percent" && dv > 100) return "ส่วนลดเกิน 100% ไม่ได้";
    if (disc > goods) return "ส่วนลดมากกว่าค่าสินค้าไม่ได้";
    if (hasShipping && (!Number.isFinite(shipN) || shipN < 0)) return "ค่าส่งต้องไม่ติดลบ";
    if (total < 0) return "ยอดบิลติดลบไม่ได้";
    return null;
  })();

  const changed = (() => {
    const a0 = ed.adjustment ?? { amount: 0, reason: "" };
    if (adjN !== a0.amount || (adjN !== 0 && reason.trim() !== a0.reason)) return true;
    if (bill2) return false;
    if (rows.length !== initialRows.length || rows.some(r => r.item_id === undefined || r.qty !== r.origQty || r.price !== r.origPrice)) return true;
    if (hasShipping && shipN !== ed.shipping) return true;
    const d0 = ed.discount ?? { type: "baht", value: 0, note: "", amount: 0 };
    const none = disc === 0 && d0.amount === 0;
    return !none && (discType !== d0.type || dv !== d0.value || discNote.trim() !== d0.note || disc !== d0.amount);
  })();

  // ---- free shipping hint (RTS): suggested, never forced
  const rule = hasShipping && rts ? ed.rts_shipping ?? null : null;
  const suggested = rule ? (rule.free_min > 0 && goods >= rule.free_min ? 0 : rule.cost) : null;

  // ---- rows
  const setRow = (key: string, patch: Partial<Row>) => setRows(rs => rs.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const openPicker = () => {
    setPickerOpen(true);
    if (catalogue || bill2) return;
    setCatalogueError(false);
    getOrderEditProducts(order.id)
      .then(res => { if (Array.isArray(res?.products)) setCatalogue(res.products); else setCatalogueError(true); })
      .catch(() => setCatalogueError(true));
  };
  const add = (p: OrderEditProduct) => {
    const there = rows.find(r => r.product_id === p.product_id);
    if (there) setRow(there.key, { qty: there.qty + 1 });
    else setRows(rs => [...rs, { key: `p${p.product_id}`, product_id: p.product_id, name: p.name, options: "", thumb: p.image, qty: 1, price: p.price, max: rts && p.stock !== null ? p.stock : null, origQty: 0, origPrice: null }]);
    setQuery("");
    setPickerOpen(false);
  };
  const shown = (catalogue ?? []).filter(p => !query.trim() || p.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);
  const full = (p: OrderEditProduct) => {
    const r = rows.find(x => x.product_id === p.product_id);
    return Boolean(r && r.max !== null && r.qty >= r.max);
  };

  // ---- save: dry run → confirm → save
  const body = (): OrderEditRequest => bill2
    ? { version: ed.version, adjustment: { amount: adjN, reason: reason.trim() } }
    : {
      version: ed.version,
      items: rows.map(r => (r.item_id ? { item_id: r.item_id, qty: r.qty, unit_price: r.price } : { product_id: r.product_id, qty: r.qty, unit_price: r.price })),
      discount: { type: discType, value: dv, note: discNote.trim() },
      ...(hasShipping ? { shipping: shipN } : {}),
      adjustment: { amount: adjN, reason: reason.trim() },
    };
  const check = async () => {
    if (why || !changed) return;
    setBusy(true);
    setError("");
    try {
      const res = await postOrderEditBill(order.id, { ...body(), dry_run: true });
      if (!res?.success) throw new Error(res?.message || "");
      setPreview(res);
    } catch (e) {
      setError((e as Error).message || "ตรวจยอดไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await postOrderEditBill(order.id, body());
      if (!res || !("id" in res)) throw new Error((res as { message?: string })?.message || "");
      setPreview(null);
      onSaved(res);
    } catch (e) {
      setError((e as Error).message || "บันทึกไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setBusy(false);
    }
  };

  // main order of a merge: the pending bill is the merged one ("Bill 1 รวม · ค่าสินค้า"); the server's own name for it comes back with the dry run
  const merge = order.detail!.merge ?? null;
  const mergedLabel = merge ? order.detail!.bill_lines?.find(l => l.state === "pending" && l.order_id === order.id)?.label : undefined;
  const label = mergedLabel ?? (rts && !bill2 ? "Bill" : ed.bill);

  return (
    <>
      <div className="custom-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6" data-bill-editor={ed.mode}>
        <p className={NOTE_INFO}>✎ <b>โหมดแก้ไขบิล</b> · {label} (รอชำระ) · บันทึกแล้วลูกค้าจะเห็นและต้องชำระตามยอดใหม่ในหน้าบิลเดิม</p>
        {merge && <p data-merge-edit-note className={NOTE_WARN}>ออเดอร์นี้รวมบิลจาก {merge.sources.map(s => s.no).join(", ")} · ส่วนที่แก้จะบวก/ลบเข้า <b>{label}</b> ที่ยังรอชำระ · บิลที่จ่ายแล้วไม่เปลี่ยน · ถ้ายกเลิกการรวมภายหลัง การแก้ไขนี้จะหาย (กลับเป็นข้อมูลก่อนรวม)</p>}

        {bill2 ? (
          <>
            <p className={NOTE_WARN}>Bill 1 (ค่าสินค้า) จ่ายแล้ว — แก้รายการสินค้าไม่ได้ · ยอด Bill 2 คำนวณจากหน้า Bill 2 Unit Prices แก้ได้เฉพาะ "ปรับยอดอื่นๆ"</p>
            <section aria-labelledby="edit-items" className="space-y-2">
              <h3 id="edit-items" className="text-theme-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">ORDER ITEMS</h3>
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
                {order.items.map(i => (
                  <li key={i.item_id} className="flex items-center gap-3 p-3 text-sm">
                    <span className="min-w-0 flex-1 truncate text-gray-800 dark:text-white/90">{i.name}</span>
                    <span className="shrink-0 text-gray-500 dark:text-gray-400">×{i.quantity}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="edit-amounts" className="space-y-2">
              <h3 id="edit-amounts" className="text-theme-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{merge ? `ยอด ${label}` : "ยอด BILL 2 · ค่าส่ง+นำเข้า"}</h3>
              <div className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                  <span className="text-gray-700 dark:text-gray-300">ยอดจาก Bill 2 Unit Prices</span>
                  <span className="flex items-center gap-3">
                    <b className="text-gray-800 dark:text-white/90">{baht(ed.bill2_base ?? 0)}</b>
                    <Link to="/bill2-unit-prices" className="inline-flex h-10 items-center text-brand-500 hover:text-brand-600">แก้ราคาต่อหน่วย →</Link>
                  </span>
                </div>
                <AdjustmentFields adj={adj} setAdj={setAdj} reason={reason} setReason={setReason} hint="เช่น ส่วนลดค่าส่ง, ค่าห่อเพิ่ม" />
              </div>
            </section>
          </>
        ) : (
          <>
            <section aria-labelledby="edit-items" className="space-y-2">
              <h3 id="edit-items" className="text-theme-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">ORDER ITEMS · แก้ไข</h3>
              <div className="rounded-xl border border-gray-200 dark:border-gray-700">
                {rows.length === 0 ? (
                  <p className="p-4 text-sm text-gray-400">ยังไม่มีสินค้า</p>
                ) : (
                  <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                    {rows.map(r => {
                      const over = r.max !== null && r.qty > r.origQty && r.qty > r.max;
                      return (
                        <li key={r.key} data-edit-row={r.item_id ?? `new-${r.product_id}`} className="flex flex-wrap items-center gap-3 p-3">
                          <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-800">
                            {r.thumb ? <img src={r.thumb} alt="" className="size-full object-cover" /> : <span aria-hidden="true">🐱</span>}
                          </span>
                          <div className="min-w-0 flex-1 basis-40">
                            <p className="truncate text-sm font-medium text-gray-800 dark:text-white/90">{r.name}</p>
                            <p className="text-theme-xs text-gray-500 dark:text-gray-400">
                              {r.options || "—"}
                              {r.max !== null && <> · <span className={over ? "font-medium text-error-600" : ""}>สต็อกใส่ได้สูงสุด {r.max}</span></>}
                              {!r.item_id && <> · <span className="text-success-600">เพิ่มใหม่</span></>}
                            </p>
                            {r.from && <FromChip no={r.from} />}
                          </div>
                          <div className="flex w-full items-center gap-2 sm:w-auto">
                            <div className="flex shrink-0 items-center overflow-hidden rounded-lg border border-gray-300 dark:border-gray-700">
                              <button type="button" className={STEP_BTN} aria-label={`ลดจำนวน ${r.name}`} disabled={r.qty <= 1} onClick={() => setRow(r.key, { qty: Math.max(1, r.qty - 1) })}>−</button>
                              <input type="number" inputMode="numeric" min={1} aria-label={`จำนวน ${r.name}`} value={r.qty} onChange={e => setRow(r.key, { qty: Math.max(0, Math.trunc(num(e.target.value)) || 0) })} className="h-10 w-10 bg-transparent text-center text-sm text-gray-800 outline-none dark:text-white/90" />
                              <button type="button" className={STEP_BTN} aria-label={`เพิ่มจำนวน ${r.name}`} disabled={r.max !== null && r.qty >= Math.max(r.max, r.origQty)} title={r.max !== null && r.qty >= r.max ? "ถึงสต็อกสูงสุดแล้ว" : undefined} onClick={() => setRow(r.key, { qty: r.qty + 1 })}>+</button>
                            </div>
                            <label className="flex min-w-0 flex-1 items-center gap-1 text-sm text-gray-500 sm:w-24 sm:flex-none">
                              ฿<input type="number" inputMode="decimal" min={0} step="0.01" aria-label={`ราคาต่อชิ้น ${r.name}`} value={r.price} onChange={e => setRow(r.key, { price: num(e.target.value) })} className={`${FIELD} w-full min-w-0 px-2 text-end`} />
                            </label>
                            <span className="w-16 shrink-0 text-end text-sm font-semibold text-gray-800 dark:text-white/90">{baht(r2(r.qty * r.price))}</span>
                            <button type="button" aria-label={`ลบ ${r.name}`} title="ลบสินค้า" onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))} className="flex size-10 shrink-0 items-center justify-center rounded-lg text-error-500 transition hover:bg-error-50 dark:hover:bg-error-500/10">✕</button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="relative border-t border-gray-100 p-3 dark:border-gray-800">
                  <input
                    type="search"
                    aria-label="เพิ่มสินค้า"
                    placeholder={`+ เพิ่มสินค้า — ${rts ? "สินค้า RTS ที่ยังมีสต็อก" : "สินค้าของรอบเดียวกัน"} (พิมพ์ชื่อ)`}
                    value={query}
                    onFocus={openPicker}
                    onChange={e => { setQuery(e.target.value); setPickerOpen(true); }}
                    onBlur={() => setTimeout(() => setPickerOpen(false), 150)}
                    className={`${INPUT} w-full border-dashed`}
                  />
                  {pickerOpen && (
                    <div role="listbox" aria-label="สินค้าที่เพิ่มได้" className="absolute inset-x-3 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900">
                      <p className="px-3 py-2 text-theme-xs text-gray-500 dark:text-gray-400">{rts ? "สินค้า RTS ที่ยังมีสต็อก" : "สินค้าของรอบเดียวกับออเดอร์"}</p>
                      {catalogueError ? <p className="px-3 py-2 text-sm text-error-600">โหลดรายการสินค้าไม่สำเร็จ</p>
                        : !catalogue ? <p className="px-3 py-2 text-sm text-gray-400">กำลังโหลด…</p>
                        : shown.length === 0 ? <p className="px-3 py-2 text-sm text-gray-400">ไม่พบสินค้า</p>
                        : shown.map(p => (
                          <button key={p.product_id} type="button" role="option" aria-selected={false} disabled={full(p)} onMouseDown={e => e.preventDefault()} onClick={() => add(p)}
                            className="flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-sm text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/[0.06]">
                            <span className="min-w-0">{p.name}{p.stock !== null && <small className="text-gray-500 dark:text-gray-400"> · เหลือ {p.stock}</small>}</span>
                            <b className="shrink-0">{baht(p.price)}</b>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section aria-labelledby="edit-amounts" className="space-y-2">
              <h3 id="edit-amounts" className="text-theme-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">ยอด</h3>
              <div className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-gray-700 dark:text-gray-300">ส่วนลด</span>
                  <span className="flex items-center gap-2">
                    <span role="group" aria-label="ประเภทส่วนลด" className="flex overflow-hidden rounded-lg border border-gray-300 dark:border-gray-700">
                      {(["baht", "percent"] as const).map(t => (
                        <button key={t} type="button" aria-pressed={discType === t} onClick={() => setDiscType(t)}
                          className={`h-10 w-10 text-sm transition ${discType === t ? "bg-brand-500 text-white" : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/[0.06]"}`}>{t === "baht" ? "฿" : "%"}</button>
                      ))}
                    </span>
                    <input type="number" inputMode="decimal" min={0} aria-label="ส่วนลด" value={discValue} onChange={e => setDiscValue(e.target.value)} className={`${INPUT} w-24 text-end`} />
                  </span>
                </div>
                <input type="text" aria-label="หมายเหตุส่วนลด" maxLength={100} placeholder="หมายเหตุส่วนลด (ไม่บังคับ) เช่น ลูกค้าประจำ, โค้ดโปรโมชัน" value={discNote} onChange={e => setDiscNote(e.target.value)} className={`${INPUT} w-full`} />
                {hasShipping && (
                  <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                    ค่าส่ง
                    <span className="flex items-center gap-1 text-gray-500">฿<input type="number" inputMode="decimal" min={0} aria-label="ค่าส่ง" value={ship} onChange={e => setShip(e.target.value)} className={`${INPUT} w-24 text-end`} /></span>
                  </label>
                )}
                <AdjustmentFields adj={adj} setAdj={setAdj} reason={reason} setReason={setReason} hint="เช่น ค่าห่อเพิ่ม, ค่าส่งด่วน" />
              </div>
            </section>
          </>
        )}

        <section aria-label="สรุปยอดใหม่" className="space-y-3">
          {suggested !== null && rule && shipN !== suggested && (
            <div data-free-shipping className={`${NOTE_WARN} flex flex-wrap items-center gap-3`}>
              <span className="min-w-0 flex-1">ค่าสินค้า {baht(goods)}{rule.free_min > 0 ? (goods >= rule.free_min ? ` ครบ ${fmt(rule.free_min)} ส่งฟรี` : ` ไม่ถึง ${fmt(rule.free_min)}`) : ""}: ค่าส่งตามกติกา = {baht(suggested)}</span>
              <Button variant="outline" size="sm" onClick={() => setShip(String(suggested))}>ใช้ {baht(suggested)}</Button>
            </div>
          )}
          <dl data-edit-summary className="space-y-2 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-700">
            {bill2 ? (
              <Line k="ยอดจาก Bill 2 Unit Prices" v={baht(ed.bill2_base ?? 0)} />
            ) : (
              <>
                <Line k="ค่าสินค้า" v={baht(goods)} />
                {disc > 0 && <Line k={`ส่วนลด${discType === "percent" ? ` ${fmt(dv)}%` : ""}${discNote.trim() ? ` · ${discNote.trim()}` : ""}`} v={baht(-disc)} cls="text-success-600 dark:text-success-400" />}
                {hasShipping && <Line k="ค่าส่ง" v={baht(shipN)} />}
                {(ed.other_fees ?? 0) !== 0 && <Line k={merge ? "ปรับจากการรวมบิล" : "ค่าใช้จ่ายอื่น"} v={baht(ed.other_fees ?? 0)} />}
              </>
            )}
            {adjN !== 0 && <Line k={`ปรับยอด${reason.trim() ? ` · ${reason.trim()}` : ""}`} v={`${adjN > 0 ? "+" : ""}${baht(adjN)}`} />}
            <div data-edit-total className={`flex items-center justify-between gap-4 rounded-lg px-4 py-3 font-semibold ${diff > 0 ? "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400" : diff < 0 ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400" : "bg-gray-50 text-gray-700 dark:bg-white/[0.03] dark:text-gray-300"}`}>
              <dt>ยอดทั้งหมด</dt><dd className="text-xl">{baht(total)}</dd>
            </div>
            <p data-edit-diff className="text-end text-theme-xs text-gray-500 dark:text-gray-400">{diff > 0 ? `เพิ่มขึ้น ${baht(diff)}` : diff < 0 ? `ลดลง ${baht(-diff)}` : "ยอดไม่เปลี่ยน"}</p>
          </dl>
        </section>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-gray-200 p-4 dark:border-gray-800 sm:px-6">
        <Button variant="outline" size="sm" onClick={onCancel} disabled={busy}>ยกเลิกการแก้ไข</Button>
        <p aria-live="polite" data-edit-why className="min-w-0 flex-1 text-end text-theme-xs text-warning-700 dark:text-warning-400">{error ? <span className="text-error-600">{error}</span> : why ? `⚠ ${why}` : ""}</p>
        <Button size="sm" onClick={() => void check()} disabled={busy || Boolean(why) || !changed}>{busy && !preview ? "กำลังตรวจ…" : "บันทึก"}</Button>
      </div>

      {preview && (
        <Modal isOpen onClose={() => !busy && setPreview(null)} className="m-4 w-full max-w-lg">
          <ModalPanel>
            <ModalHeader>
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">บันทึกการแก้ไขบิล {formatOrderNo(order.id)}?</h3>
            </ModalHeader>
            <ModalBody className="space-y-4 text-sm text-gray-700 dark:text-gray-300" data-edit-confirm>
              <p><b className="text-gray-800 dark:text-white/90">{order.customer.username || "—"}</b> · {merge ? preview.bill : label}</p>
              <p><b className="text-gray-800 dark:text-white/90">ยอดทั้งหมด {baht(preview.new_total)}</b> ({preview.new_total > preview.old_total ? `เพิ่มขึ้น ${baht(r2(preview.new_total - preview.old_total))}` : preview.new_total < preview.old_total ? `ลดลง ${baht(r2(preview.old_total - preview.new_total))}` : "เท่าเดิม"})</p>
              <ul className="list-disc space-y-1 ps-5">{preview.changes.map(c => <li key={c}>{c}</li>)}</ul>
              <p className={NOTE_INFO}>ลูกค้าจะเห็นและต้องชำระ <b>{baht(preview.new_total)}</b> ในหน้าบิลเดิม · แอดมินแจ้งลูกค้าทาง LINE</p>
            </ModalBody>
            <ModalFooter>
              {error && <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p>}
              <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => setPreview(null)} disabled={busy}>กลับไปแก้</Button>
              <Button size="sm" className="flex-1 sm:flex-none" onClick={() => void save()} disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</Button>
            </ModalFooter>
          </ModalPanel>
        </Modal>
      )}
    </>
  );
}

function Line({ k, v, cls = "" }: { k: string; v: string; cls?: string }) {
  return (
    <div className={`flex justify-between gap-4 ${cls || "text-gray-700 dark:text-gray-300"}`}>
      <dt className="min-w-0 break-words">{k}</dt><dd className="shrink-0">{v}</dd>
    </div>
  );
}

function AdjustmentFields({ adj, setAdj, reason, setReason, hint }: { adj: string; setAdj: (v: string) => void; reason: string; setReason: (v: string) => void; hint: string }) {
  const need = num(adj) !== 0 && !reason.trim();
  return (
    <>
      <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
        ปรับยอดอื่นๆ (+ เพิ่ม / − ลด)
        <span className="flex items-center gap-1 text-gray-500">฿<input type="number" inputMode="decimal" aria-label="ปรับยอดอื่นๆ" value={adj} onChange={e => setAdj(e.target.value)} className={`${INPUT} w-24 text-end`} /></span>
      </label>
      <input type="text" aria-label="เหตุผลการปรับยอด" aria-invalid={need} maxLength={100} placeholder={`เหตุผลการปรับยอด (บังคับเมื่อปรับยอด) ${hint}`} value={reason} onChange={e => setReason(e.target.value)}
        className={`${INPUT} w-full ${need ? "border-error-500 focus:border-error-300 focus:ring-error-500/20" : ""}`} />
    </>
  );
}
