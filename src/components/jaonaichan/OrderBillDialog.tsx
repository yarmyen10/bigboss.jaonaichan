import { useEffect, useState } from "react";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import type { OrderBillActionResponse, OrderDetailResponse, OrderStockWarning } from "../../interfaces/order.jaonaichan";
import { postOrderBillAction } from "../../services/jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";

/** What the confirm dialog shows (business-rules §5): Member no., Type, amount, what was paid, the status a restore goes back to. */
export interface OrderBillTarget {
  id: number;
  username: string;
  type: string;            // "RTS" / "Pre-order #26"
  total: number;
  paid: number;
  restoreTo?: string;      // display name of the status before cancel
}

export type OrderBillAction = "cancel" | "restore";

interface Props {
  action: OrderBillAction | null;
  target: OrderBillTarget | null;
  onClose: () => void;
  /** after the server said yes: the updated order; the dialog closes itself unless a restore came back with stock warnings */
  onDone: (action: OrderBillAction, order: OrderDetailResponse, warnings: OrderStockWarning[]) => void;
}

export const RED_BUTTON = "inline-flex h-10 items-center justify-center rounded-lg bg-error-500 px-4 text-sm font-medium text-white shadow-theme-xs transition hover:bg-error-600 disabled:cursor-not-allowed disabled:opacity-50";
const baht = (n: number) => `฿${Number(n).toLocaleString()}`;

// The system's own confirm dialog for ยกเลิกบิล / ↺ กู้คืนบิล (never window.confirm) — used by the order drawer and the table.
export default function OrderBillDialog({ action, target, onClose, onDone }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<OrderStockWarning[] | null>(null);
  const open = action !== null && target !== null;

  useEffect(() => { if (open) { setBusy(false); setError(""); setWarnings(null); } }, [open, action, target?.id]);

  if (!open) return null;
  const no = formatOrderNo(target.id);
  const cancel = action === "cancel";
  const close = () => { if (!busy) onClose(); };

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      const res: OrderBillActionResponse = await postOrderBillAction(target.id, action);
      if (!res || !("id" in res)) throw new Error((res as { message?: string })?.message || "");
      onDone(action, res, res.warnings ?? []);
      if (res.warnings?.length) setWarnings(res.warnings);
      else onClose();
    } catch (e) {
      setError((e as Error).message || `${cancel ? "ยกเลิกบิล" : "กู้คืนบิล"}ไม่สำเร็จ กรุณาลองใหม่`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={close} className="m-4 w-full max-w-lg">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            {warnings ? `กู้คืนบิล ${no} แล้ว` : cancel ? `ยกเลิกบิล ${no}?` : `กู้คืนบิล ${no}?`}
          </h3>
        </ModalHeader>
        <ModalBody className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
          {warnings ? (
            <div data-stock-warnings className="space-y-2 rounded-lg border border-warning-200 bg-warning-50 p-4 text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400">
              <p className="font-semibold">สต็อกไม่พอ — ตัดสต็อกแล้ว แต่ต้องเติมหรือแจ้งลูกค้า</p>
              <ul className="space-y-1">
                {warnings.map(w => <li key={w.name}>{w.name}: ต้องใช้ {w.needed} · เหลือ {w.available}</li>)}
              </ul>
            </div>
          ) : (
            <>
              <dl className="grid grid-cols-3 gap-x-4 gap-y-2">
                <dt className="text-gray-500 dark:text-gray-400">Member no.</dt><dd className="col-span-2 font-semibold text-gray-800 dark:text-white/90">{target.username || "—"}</dd>
                <dt className="text-gray-500 dark:text-gray-400">Type</dt><dd className="col-span-2">{target.type}</dd>
                <dt className="text-gray-500 dark:text-gray-400">ยอด</dt><dd className="col-span-2 font-semibold text-gray-800 dark:text-white/90">{baht(target.total)}</dd>
              </dl>
              {cancel ? (
                <p>สถานะจะเปลี่ยนเป็น <b>Cancelled</b> และลูกค้าจะจ่ายบิลนี้ไม่ได้ · กู้คืนได้ภายหลัง</p>
              ) : (
                <p>สถานะจะกลับเป็น <b>{target.restoreTo || "สถานะก่อนยกเลิก"}</b> เหมือนก่อนยกเลิก</p>
              )}
              {cancel && target.paid > 0 && (
                <p data-refund-warning className="rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 font-medium text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400">
                  ลูกค้าจ่ายแล้ว {baht(target.paid)} — แอดมินต้องโอนคืนเอง
                </p>
              )}
            </>
          )}
        </ModalBody>
        <ModalFooter>
          {error && <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p>}
          {warnings ? (
            <Button size="sm" className="flex-1 sm:flex-none" onClick={onClose}>รับทราบ</Button>
          ) : (
            <>
              <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={close} disabled={busy}>ไม่ใช่</Button>
              {cancel ? (
                <button type="button" className={`${RED_BUTTON} flex-1 sm:flex-none`} onClick={() => void confirm()} disabled={busy}>{busy ? "กำลังยกเลิก…" : "ยืนยันยกเลิก"}</button>
              ) : (
                <Button size="sm" className="flex-1 sm:flex-none" onClick={() => void confirm()} disabled={busy}>{busy ? "กำลังกู้คืน…" : "กู้คืน"}</Button>
              )}
            </>
          )}
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
