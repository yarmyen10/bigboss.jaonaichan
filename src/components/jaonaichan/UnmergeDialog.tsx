import { useEffect, useRef, useState } from "react";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import type { OrderDetailResponse } from "../../interfaces/order.jaonaichan";
import { postUnmerge } from "../../services/jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import { RED_BUTTON } from "./OrderBillDialog";

/** What the dialog shows: the main order and the orders that were merged into it. */
export interface UnmergeTarget {
  id: number;
  username: string;
  sources: { id: number; no: string }[];
}

interface Props {
  target: UnmergeTarget | null;
  onClose: () => void;
  /** the merge is undone: the main order as GET /orders/{id} answers it */
  onDone: (order: OrderDetailResponse) => void;
  /** a refusal or an unknown result: the drawer and the list must be read again */
  onStale: () => void;
}

// The system's own confirm dialog for ยกเลิกการรวมบิล (business-rules §7.6, never window.confirm), opened from the main order's drawer.
export default function UnmergeDialog({ target, onClose, onDone, onStale }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);   // the answer is known (refused) or unknown: asking again would not help
  const sending = useRef(false);               // a second click before React redraws must not send a second request

  useEffect(() => { if (target) { setBusy(false); setError(""); setStale(false); sending.current = false; } }, [target]);

  if (!target) return null;
  const main = formatOrderNo(target.id);
  const close = () => { if (!sending.current) onClose(); };

  const confirm = async () => {
    if (sending.current || stale) return;
    sending.current = true;
    setBusy(true);
    setError("");
    const res = await postUnmerge(target.id);
    sending.current = false;
    setBusy(false);
    if (res.kind === "done") { onDone(res.order); return; }
    if (res.kind === "unknown") {
      setError("ยังไม่ทราบว่ายกเลิกการรวมสำเร็จหรือไม่ (ไม่ได้รับคำตอบจากเซิร์ฟเวอร์) — ปิดหน้าต่างนี้แล้วตรวจออเดอร์อีกครั้ง");
      setStale(true);
      onStale();
      return;
    }
    setError(res.message);
    if (res.code === "cannot_unmerge" || res.code === "not_found") { setStale(true); onStale(); }   // busy / merge_failed: nothing was written, try again
  };

  return (
    <Modal isOpen onClose={close} className="m-4 w-full max-w-lg">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">ยกเลิกการรวมบิล?</h3>
        </ModalHeader>
        <ModalBody className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
          <p>ออเดอร์ที่จะแยกกลับเป็นแบบเดิมก่อนรวม · Bill รวมจะถูกยกเลิก</p>
          <ul data-unmerge-orders className="space-y-1">
            <li><b className="text-gray-800 dark:text-white/90">{main}</b> · ออเดอร์หลัก · {target.username || "—"}</li>
            {target.sources.map(s => <li key={s.id}><b className="text-gray-800 dark:text-white/90">{s.no}</b> · แยกออกจากออเดอร์หลัก</li>)}
          </ul>
          <p data-unmerge-warning className="rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 font-medium text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-400">
            การแก้ไขที่ทำหลังรวมบิล (เช่น Edit Bill) จะหายไป — กลับเป็นข้อมูลก่อนรวม
          </p>
        </ModalBody>
        <ModalFooter>
          {error && <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p>}
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={close} disabled={busy}>{stale ? "ปิด" : "ไม่ใช่"}</Button>
          <button type="button" className={`${RED_BUTTON} flex-1 sm:flex-none`} onClick={() => void confirm()} disabled={busy || stale} aria-busy={busy}>{busy ? "กำลังยกเลิกการรวม…" : "ยกเลิกการรวม"}</button>
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
