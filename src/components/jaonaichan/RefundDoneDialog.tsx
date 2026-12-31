import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import type { OrderRefund } from "../../interfaces/order.jaonaichan";
import { postRefundTransfer } from "../../services/jaonaichan";
import { useMergeWrite } from "../../hooks/jaonaichan/useMergeWrite";
import { baht } from "../../utils/baht";

// the small buttons of the refund tab and boxes
// prototype .btn.sm / .lkb: 32px from lg, a 40px touch target below it (ADR)
const SMALL = "inline-flex h-10 shrink-0 items-center justify-center rounded-lg px-2.5 font-medium whitespace-nowrap transition lg:h-8";
export const REFUND_PRIMARY = `${SMALL} bg-brand-500 text-theme-sm text-white hover:bg-brand-600`;
export const REFUND_LIGHT = `${SMALL} gap-1 border text-theme-xs`;

/** What the refund dialogs show and send: the order, its customer and the refund as the screen shows it. */
export interface RefundTarget {
  id: number;
  username: string;
  refund: OrderRefund;
}

interface Props {
  target: RefundTarget | null;
  onClose: () => void;
  /** the transfer is recorded */
  onDone: () => void;
  /** a refusal or an unknown result: the drawer and the lists must be read again */
  onStale: () => void;
}

// The confirm dialog for "โอนคืนแล้ว" (card #89, never window.confirm), opened from the "รอคืนเงิน" tab or the order's drawer.
// It sends the refund, amount and account shown here: the server writes nothing when one of them is not what it is now.
export default function RefundDoneDialog({ target, onClose, onDone, onStale }: Props) {
  // busy / a failed write: nothing was written, try again
  const write = useMergeWrite(target, {
    staleCodes: ["cannot_refund", "changed", "no_account", "merged", "not_found"],
    unknownMessage: "ยังไม่ทราบว่าบันทึกการโอนคืนสำเร็จหรือไม่ (ไม่ได้รับคำตอบจากเซิร์ฟเวอร์) — ปิดหน้าต่างนี้แล้วตรวจออเดอร์อีกครั้ง",
    onDone, onStale,
  });
  const { busy, error, stale } = write;

  if (!target?.refund.account) return null;
  const close = () => write.close(onClose);
  const { amount, account, key } = target.refund;

  return (
    <Modal isOpen onClose={close} className="m-4 w-full max-w-lg">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">โอนคืน {target.username || "ลูกค้า"} แล้ว?</h3>
        </ModalHeader>
        <ModalBody className="space-y-3 text-sm text-gray-600 dark:text-gray-300">
          <div data-refund-facts>
            <p className="text-2xl font-semibold text-gray-800 dark:text-white/90">{baht(amount)}</p>
            <p>{account.bank} · <b>{account.no}</b></p>
            <p className="break-words">{account.name}</p>
          </div>
          <p className="rounded-lg bg-gray-100 px-3 py-2.5 text-theme-xs dark:bg-white/5">บันทึกว่าโอนแล้วเท่านั้น ระบบไม่ได้โอนเงินให้ · สลิปส่งให้ลูกค้าเอง</p>
          <p data-refund-warning className="rounded-lg bg-warning-50 px-3 py-2.5 text-theme-xs text-warning-800 dark:bg-warning-500/15 dark:text-warning-400">
            บันทึกแล้วถอนคืนไม่ได้ {key.startsWith("merge:") ? "และจะยกเลิกการรวมบิลนี้ไม่ได้อีก" : "และจะดึงกลับหรือลดยอดคืนนี้ไม่ได้อีก"}
          </p>
        </ModalBody>
        <ModalFooter>
          {error && <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p>}
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={close} disabled={busy}>{stale ? "ปิด" : "ไม่ใช่"}</Button>
          <Button size="sm" className="flex-1 sm:flex-none" onClick={() => void write.confirm(() => postRefundTransfer(target.id, target.refund))} disabled={busy || stale}>{busy ? "กำลังบันทึก…" : "โอนคืนแล้ว"}</Button>
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
