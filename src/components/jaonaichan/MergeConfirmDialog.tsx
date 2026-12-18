import { useState } from "react";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import Select from "../form/Select";
import type { MergeCustomer, MergePreview } from "../../interfaces/order.jaonaichan";
import { postMergePreview } from "../../services/jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import { TypeChip } from "./OrderListTable";

export const MERGE_BUTTON = "inline-flex h-10 items-center justify-center rounded-lg bg-theme-purple-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-theme-purple-700 disabled:cursor-not-allowed disabled:opacity-50";

const baht = (n: number) => `฿${Number(n).toLocaleString()}`;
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
}

// Merge Bills confirm dialog (business-rules §7.7). Round 2 is read only: the confirm button is shown but disabled — nothing is written.
export default function MergeConfirmDialog({ customer, ids, initial, onClose }: Props) {
  const [preview, setPreview] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectKey, setSelectKey] = useState(0);   // the dropdown is uncontrolled: remount it to put the old main order back after a refusal

  const changeTarget = async (v: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await postMergePreview(ids, Number(v));
      if (!res || !("ok" in res)) throw new Error((res as { message?: string })?.message || "");
      setPreview(res);
    } catch (e) {
      setError((e as Error).message || "คำนวณไม่สำเร็จ กรุณาลองใหม่");
      setSelectKey(k => k + 1);
    } finally {
      setBusy(false);
    }
  };

  const target = preview.orders.find(o => o.id === preview.target_id);
  const ordered = target ? [target, ...preview.orders.filter(o => o.id !== target.id)] : preview.orders;
  const result = preview.result ? RESULT[preview.result] : null;
  const amount = preview.result === "collect" ? preview.collect : preview.result === "refund" ? preview.refund : 0;
  const rtsById = new Map(preview.orders.map(o => [o.id, o.rts]));
  const dup = preview.duplicate_shipping ?? 0;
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
    <Modal isOpen onClose={onClose} className="m-4 w-full max-w-2xl">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">{customer.username}</h3>
          <div data-merge-head className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
            <span>{customer.name} · รวมบิล {preview.orders.length} ออเดอร์ เข้า</span>
            {pick}
            {target && <TypeChip rts={target.rts} round={target.round} />}
          </div>
        </ModalHeader>
        <ModalBody className={`space-y-4 ${busy ? "opacity-60" : ""}`}>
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
                          {added && <span className="mt-1 inline-block rounded-md bg-theme-purple-50 px-1.5 text-theme-xs font-medium text-theme-purple-700 dark:bg-theme-purple-500/15 dark:text-theme-purple-500">+ จาก {o.no}</span>}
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
          {error ? <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p> : <p data-merge-soon className="w-full text-sm text-gray-500 sm:w-auto dark:text-gray-400">ปุ่มยืนยันจะเปิดใช้ในรอบถัดไป</p>}
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={onClose}>ยกเลิก</Button>
          <button type="button" disabled className={`${MERGE_BUTTON} flex-1 sm:flex-none`}>ยืนยันรวมบิล</button>
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
