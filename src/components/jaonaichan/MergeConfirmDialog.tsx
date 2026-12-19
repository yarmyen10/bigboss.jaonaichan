import { useRef, useState } from "react";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import Select from "../form/Select";
import type { MergeCustomer, MergePreview, OrderDetailResponse } from "../../interfaces/order.jaonaichan";
import { postMerge, postMergePreview } from "../../services/jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import { TypeChip } from "./OrderListTable";
import { FromChip } from "./MergeChips";

export const MERGE_BUTTON = "inline-flex h-10 items-center justify-center rounded-lg bg-theme-purple-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-theme-purple-700 disabled:cursor-not-allowed disabled:opacity-50";

const baht = (n: number) => `฿${Number(n).toLocaleString()}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const billLabel = (n: 1 | 2) => n === 2 ? "Bill 2 · ค่าส่ง+นำเข้า" : "Bill 1 · ค่าสินค้า";

const RESULT = {
  collect: { box: "bg-warning-50 text-warning-800 dark:bg-warning-500/15 dark:text-warning-400", text: "เก็บเพิ่มจากลูกค้า" },
  refund: { box: "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400", text: "โอนคืนลูกค้า" },
  paid: { box: "bg-success-50 text-success-800 dark:bg-success-500/15 dark:text-success-400", text: "ชำระครบแล้ว" },
};

interface Props {
  customer: MergeCustomer;
  ids: number[];                 // the ticked orders
  initial: MergePreview;         // the preview the tab already has (default main order)
  onClose: () => void;
  onDone: (order: OrderDetailResponse) => void;   // the merge is written: the main order as GET /orders/{id} answers it
  onStale: () => void;                            // something changed behind the dialog, or the result is unknown: the page reloads its lists
}

// Merge Bills confirm dialog (business-rules §7.7). The server checks the set again on confirm and refuses when the amount differs from the one shown.
export default function MergeConfirmDialog({ customer, ids, initial, onClose, onDone, onStale }: Props) {
  const [preview, setPreview] = useState(initial);
  const [busy, setBusy] = useState(false);           // the numbers are being recalculated
  const [sending, setSending] = useState(false);     // the merge request is on its way
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);         // the numbers on screen cannot be confirmed any more
  const [selectKey, setSelectKey] = useState(0);   // the dropdown is uncontrolled: remount it to put the old main order back after a refusal
  const sendingRef = useRef(false);                  // a second click before React redraws must not send a second request

  const loadPreview = async (target?: number): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await postMergePreview(ids, target);
      if (!res || !("ok" in res)) throw new Error((res as { message?: string })?.message || "");
      setPreview(res);
      return true;
    } catch (e) {
      setError((e as Error).message || "คำนวณไม่สำเร็จ กรุณาลองใหม่");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const changeTarget = async (v: string) => {
    if (sendingRef.current) return;
    setError("");
    if (!(await loadPreview(Number(v)))) setSelectKey(k => k + 1);
  };

  // collect − refund exactly as the result box shows it; the server refuses (409 changed) when the orders say something else now
  const net = r2((preview.collect ?? 0) - (preview.refund ?? 0));

  const confirm = async () => {
    if (sendingRef.current || stale || !preview.ok || preview.target_id === null) return;
    sendingRef.current = true;
    setSending(true);
    setError("");
    const res = await postMerge(ids, preview.target_id, net);
    sendingRef.current = false;
    setSending(false);
    if (res.kind === "done") { onDone(res.order); return; }
    if (res.kind === "unknown") {
      setError("ยังไม่ทราบว่ารวมบิลสำเร็จหรือไม่ (ไม่ได้รับคำตอบจากเซิร์ฟเวอร์) — ปิดหน้าต่างนี้ ตรวจรายการออเดอร์ แล้วค่อยลองใหม่ถ้ายังไม่ถูกรวม");
      setStale(true);
      onStale();
      return;
    }
    setError(res.message);
    if (res.code === "changed") {          // new numbers on screen, and a new click to confirm them
      if (!(await loadPreview(preview.target_id))) setStale(true);
    } else if (res.code === "blocked" || res.code === "not_found") {
      setStale(true);
      onStale();
    }                                       // busy / merge_failed / a refused body: nothing was written, the same button tries again
  };
  const close = () => { if (!sendingRef.current) onClose(); };

  const target = preview.orders.find(o => o.id === preview.target_id);
  const ordered = target ? [target, ...preview.orders.filter(o => o.id !== target.id)] : preview.orders;
  const result = preview.result ? RESULT[preview.result] : null;
  const amount = preview.result === "collect" ? preview.collect : preview.result === "refund" ? preview.refund : 0;
  const rtsById = new Map(preview.orders.map(o => [o.id, o.rts]));
  const dup = preview.duplicate_shipping ?? 0;   // + = shipping not charged twice · − = shipping added by the merge
  const freeShip = preview.target_stage === "RTS" && preview.new_shipping === 0;

  const pick = preview.targets.length > 1 ? (
    <span className="inline-block w-44 align-middle">
      <Select
        key={`${preview.target_id}-${selectKey}`}
        options={preview.targets.map(id => ({ value: String(id), label: formatOrderNo(id) }))}
        placeholder={null}
        defaultValue={String(preview.target_id)}
        onChange={v => void changeTarget(v)}
        id="merge-target"
      />
    </span>
  ) : target ? <b className="text-gray-800 dark:text-white/90">{target.no}</b> : null;

  return (
    <Modal isOpen onClose={close} className="m-4 w-full max-w-2xl">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">{customer.username}</h3>
          <div data-merge-head className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
            <span>{customer.name} · รวมบิล {preview.orders.length} ออเดอร์ เข้า</span>
            {pick}
            {target && <TypeChip rts={target.rts} round={target.round} />}
          </div>
        </ModalHeader>
        <ModalBody className={`space-y-4 ${busy || sending ? "opacity-60" : ""}`}>
          {!preview.ok ? (
            <p data-merge-block role="alert" className="rounded-lg bg-error-50 px-4 py-3 text-sm font-medium text-error-700 dark:bg-error-500/15 dark:text-error-400">{preview.block}</p>
          ) : (
            <>
              <div>
                <ul data-merge-items className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
                  {ordered.flatMap(o => o.items.map(i => {
                    const added = o.id !== preview.target_id;
                    return (
                      <li key={i.item_id} data-merge-item={added ? "added" : "main"} className={`flex items-center gap-3 border-l-3 border-t border-t-gray-100 px-3 py-3 first:border-t-0 dark:border-t-white/[0.05] ${added ? "border-l-theme-purple-500 bg-theme-purple-25 dark:bg-theme-purple-500/10" : "border-l-transparent"}`}>
                        <div className="min-w-0 flex-1 text-sm text-gray-800 dark:text-white/90">
                          <p className="break-words">{i.name}</p>
                          {added && <FromChip no={o.no} />}
                        </div>
                        <span className="shrink-0 text-sm text-gray-500 dark:text-gray-400">×{i.qty}</span>
                        <span className="w-20 shrink-0 text-end text-sm font-medium text-gray-800 dark:text-white/90">{baht(i.total)}</span>
                      </li>
                    );
                  }))}
                </ul>
                <p className="mt-2 flex items-center gap-2 text-theme-xs text-gray-500 dark:text-gray-400">
                  <i aria-hidden="true" className="inline-block h-1.5 w-3.5 rounded-sm bg-theme-purple-500" />สินค้าที่เพิ่มเข้ามา
                </p>
              </div>

              <div data-merge-summary className="space-y-2 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-800">
                {(preview.unpaid ?? []).length ? preview.unpaid!.map(u => (
                  <div key={`${u.order_id}-${u.bill}`} className="flex justify-between gap-3 text-gray-800 dark:text-white/90">
                    <span>ค้างชำระ {u.no} · {rtsById.get(u.order_id) ? "Bill 1" : billLabel(u.bill)}</span>
                    <span className="shrink-0">{baht(u.amount)}</span>
                  </div>
                )) : (
                  <div className="flex justify-between gap-3 text-gray-800 dark:text-white/90"><span>ค้างชำระ</span><span>฿0</span></div>
                )}
                {dup > 0 && (
                  <div className="flex justify-between gap-3 text-success-500">
                    <span>ไม่คิดค่าส่งซ้ำ{freeShip ? ` (ครบ ${preview.settings.free_min} ส่งฟรี)` : ""}</span>
                    <span className="shrink-0">−{baht(dup)}</span>
                  </div>
                )}
                {dup < 0 && (
                  <div className="flex justify-between gap-3 text-gray-800 dark:text-white/90">
                    <span>ค่าส่งหลังรวม</span>
                    <span className="shrink-0">+{baht(-dup)}</span>
                  </div>
                )}
                {result && (
                  <div data-merge-result={preview.result} className={`flex items-center justify-between gap-3 rounded-lg px-4 py-3 font-semibold ${result.box}`}>
                    <span>{result.text}</span>
                    <b className="text-xl">{baht(amount ?? 0)}</b>
                  </div>
                )}
              </div>

              {preview.result === "collect" && <p className="rounded-lg bg-gray-100 px-4 py-3 text-theme-sm text-gray-600 dark:bg-white/5 dark:text-gray-400">ลูกค้าจ่ายผ่านหน้าบิลเดิม (QR เดิม) · แอดมินส่งลิงก์บิลทาง LINE · Pack ได้เมื่อจ่ายครบ</p>}
              {preview.result === "refund" && <p className="rounded-lg bg-gray-100 px-4 py-3 text-theme-sm text-gray-600 dark:bg-white/5 dark:text-gray-400">แอดมินโอนคืนเอง แล้วกด "บันทึกว่าโอนคืนแล้ว" ในออเดอร์</p>}
            </>
          )}
        </ModalBody>
        <ModalFooter>
          {error && <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p>}
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={close} disabled={sending}>{stale ? "ปิด" : "ยกเลิก"}</Button>
          <button type="button" onClick={() => void confirm()} disabled={sending || busy || stale || !preview.ok} aria-busy={sending} className={`${MERGE_BUTTON} flex-1 sm:flex-none`}>{sending ? "กำลังรวมบิล…" : "ยืนยันรวมบิล"}</button>
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
