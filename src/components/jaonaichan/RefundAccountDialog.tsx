import { useState } from "react";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import Button from "../ui/button/Button";
import Label from "../form/Label";
import Select from "../form/Select";
import Input from "../form/input/InputField";
import { postRefundAccount } from "../../services/jaonaichan";
import { useMergeWrite } from "../../hooks/jaonaichan/useMergeWrite";
import { baht } from "../../utils/baht";
import { formatOrderNo } from "../../utils/orderNo";
import type { RefundTarget } from "./RefundDoneDialog";

// Refunds_API::BANKS in the theme, which refuses any other name
const REFUND_BANKS = ["กสิกรไทย", "ไทยพาณิชย์", "กรุงเทพ", "กรุงไทย", "กรุงศรีอยุธยา", "ทหารไทยธนชาต", "ออมสิน", "ธ.ก.ส.", "ยูโอบี", "พร้อมเพย์ (เบอร์โทร)"];

interface Props {
  target: RefundTarget;
  onClose: () => void;
  onDone: () => void;
  onStale: () => void;
}

// "กรอกแทน" / "แก้ไข": the admin enters the account the customer gets the refund on (card #89). Render it only while it is open: it starts from the account of its target.
export default function RefundAccountDialog({ target, onClose, onDone, onStale }: Props) {
  const [bank, setBank] = useState(target.refund.account?.bank ?? "");
  const [no, setNo] = useState(target.refund.account?.no ?? "");
  const [name, setName] = useState(target.refund.account?.name ?? "");
  const write = useMergeWrite(target, {
    staleCodes: ["cannot_refund", "merged", "not_found"],
    unknownMessage: "ยังไม่ทราบว่าบันทึกบัญชีสำเร็จหรือไม่ (ไม่ได้รับคำตอบจากเซิร์ฟเวอร์) — ปิดหน้าต่างนี้แล้วตรวจอีกครั้ง",
    onDone, onStale,
  });
  const { busy, error, stale } = write;
  const close = () => write.close(onClose);
  const digits = no.replace(/\D/g, "");
  const ready = bank !== "" && digits.length >= 10 && digits.length <= 15 && name.trim() !== "";

  return (
    <Modal isOpen onClose={close} className="m-4 w-full max-w-lg">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">บัญชีรับเงินคืน · {target.username || "ลูกค้า"}</h3>
          <p className="text-sm text-gray-400">{formatOrderNo(target.id)} · {baht(target.refund.amount)}</p>
        </ModalHeader>
        <ModalBody className="space-y-4">
          <div>
            <Label htmlFor="refund-bank">ธนาคาร *</Label>
            <Select id="refund-bank" options={REFUND_BANKS.map(b => ({ value: b, label: b }))} placeholder="เลือกธนาคาร" defaultValue={bank} onChange={setBank} />
          </div>
          <div>
            <Label htmlFor="refund-no">เลขบัญชี *</Label>
            <Input id="refund-no" inputMode="numeric" maxLength={18} value={no} onChange={e => setNo(e.target.value.replace(/[^0-9-]/g, ""))} />
          </div>
          <div>
            <Label htmlFor="refund-name">ชื่อบัญชี *</Label>
            <Input id="refund-name" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
          </div>
        </ModalBody>
        <ModalFooter>
          {error && <p role="alert" className="w-full text-sm text-error-600 sm:w-auto">{error}</p>}
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={close} disabled={busy}>{stale ? "ปิด" : "ยกเลิก"}</Button>
          <Button size="sm" className="flex-1 sm:flex-none" onClick={() => void write.confirm(() => postRefundAccount(target.id, { bank, no: digits, name: name.trim() }))} disabled={!ready || busy || stale}>{busy ? "กำลังบันทึก…" : "บันทึก"}</Button>
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
