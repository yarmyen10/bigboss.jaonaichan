import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import type { OrderDetailResponse } from "../../interfaces/order.jaonaichan";
import { postRefundDone } from "../../services/jaonaichan";
import { useMergeWrite } from "../../hooks/jaonaichan/useMergeWrite";
import { formatOrderNo } from "../../utils/orderNo";
import { RED_BUTTON } from "./OrderBillDialog";

/** What the dialog shows and sends: the main order, its customer and the refund as the drawer shows it. */
export interface RefundTarget {
  id: number;
  username: string;
  amount: number;
}

interface Props {
  target: RefundTarget | null;
  onClose: () => void;
  /** the refund is recorded: the main order as GET /orders/{id} answers it */
  onDone: (order: OrderDetailResponse) => void;
  /** a refusal or an unknown result: the drawer, the list and the history must be read again */
  onStale: () => void;
}

// The confirm dialog for "บันทึกว่าโอนคืนแล้ว" (card #67 round 4, never window.confirm), opened from the main order's drawer.
// The amount sent is the one shown here: the server writes nothing when it is not the refund due now.
export default function RefundDoneDialog({ target, onClose, onDone, onStale }: Props) {
  // busy / a failed write / a wrong amount: nothing was written, try again
  const write = useMergeWrite(target, {
    staleCodes: ["cannot_refund", "changed", "merged", "not_found"],
    unknownMessage: "ยังไม่ทราบว่าบันทึกการโอนคืนสำเร็จหรือไม่ (ไม่ได้รับคำตอบจากเซิร์ฟเวอร์) — ปิดหน้าต่างนี้แล้วตรวจออเดอร์อีกครั้ง",
    onDone, onStale,
  });
  const { busy, error, stale } = write;

  if (!target) return null;
  const close = () => write.close(onClose);

  return (
    <Modal isOpen onClose={close} className="m-4 w-full max-w-lg">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">บันทึกว่าโอนคืนแล้ว?</h3>
        </ModalHeader>
        <ModalBody className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
          <ul data-refund-facts className="space-y-1">
            <li>ออเดอร์ <b className="text-gray-800 dark:text-white/90">{formatOrderNo(target.id)}</b></li>
            <li>ลูกค้า <b className="text-gray-800 dark:text-white/90">{target.username || "—"}</b></li>
            <li>ยอดที่โอนคืน <b className="text-gray-800 dark:text-white/90">฿{Number(target.amount).toLocaleString()}</b></li>
          </ul>
          <p data-refund-warning className="rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 font-medium text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400">
            บันทึกแล้วถอนคืนไม่ได้ และจะยกเลิกการรวมบิลนี้ไม่ได้อีก
          </p>
        </ModalBody>
        <ModalFooter>
          {error && <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p>}
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={close} disabled={busy}>{stale ? "ปิด" : "ยังไม่ใช่"}</Button>
          <button type="button" className={`${RED_BUTTON} flex-1 sm:flex-none`} onClick={() => void write.confirm(() => postRefundDone(target.id, target.amount))} disabled={busy || stale} aria-busy={busy}>{busy ? "กำลังบันทึก…" : "บันทึกว่าโอนคืนแล้ว"}</button>
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
