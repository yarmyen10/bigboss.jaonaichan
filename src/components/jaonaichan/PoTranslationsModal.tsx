import { useState } from "react";
import type { PoTranslation, PoTranslationInput } from "../../interfaces/purchase-order-export.jaonaichan";
import Input from "../form/input/InputField";
import Label from "../form/Label";
import Button from "../ui/button/Button";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";

const MAX = 200;   // the server's limit for one word

interface Props {
  /** the words the document prints (product names, options, units) */
  terms: string[];
  dict: Map<string, PoTranslation>;
  onClose: () => void;
  /** "" = saved, else the message to show */
  onSave: (rows: PoTranslationInput[]) => Promise<string>;
  onSaved: () => void;
}

// "ตรวจ / แก้คำแปล": every word of the document with its Chinese and English, editable. Saved words are the dictionary for every later round (business-rules §8).
export default function PoTranslationsModal({ terms, dict, onClose, onSave, onSaved }: Props) {
  const [rows, setRows] = useState(() => terms.map(th => ({ th, cn: dict.get(th)?.cn ?? "", en: dict.get(th)?.en ?? "" })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // no translation yet → first, so the admin sees what is missing without scrolling
  const [order] = useState(() => [...terms.keys()].sort((a, b) => Number(!!dict.get(terms[a])?.cn && !!dict.get(terms[a])?.en) - Number(!!dict.get(terms[b])?.cn && !!dict.get(terms[b])?.en) || a - b));

  const edit = (i: number, key: "cn" | "en", v: string) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  const changed = rows.filter(r => r.th.length <= MAX && (r.cn.trim() !== (dict.get(r.th)?.cn ?? "") || r.en.trim() !== (dict.get(r.th)?.en ?? "")));

  const submit = async () => {
    if (changed.length === 0) { onClose(); return; }
    setBusy(true);
    setError("");
    const msg = await onSave(changed.map(r => ({ th: r.th, cn: r.cn.trim(), en: r.en.trim() })));
    setBusy(false);
    if (msg) { setError(msg); return; }
    onSaved();
  };

  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} className="m-4 w-full max-w-2xl">
      <ModalPanel>
        <ModalHeader>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">ตรวจ / แก้คำแปล</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">คำในใบสั่งซื้อนี้ · บันทึกแล้วใช้ซ้ำทุกรอบ ไม่ต้องแปลใหม่</p>
        </ModalHeader>
        <ModalBody>
          {terms.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">ยังไม่มีคำในใบสั่งซื้อ</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-white/[0.05]">
              {order.map(i => {
                const r = rows[i], saved = dict.get(r.th), missing = !saved?.cn || !saved?.en;
                return (
                  <li key={r.th} data-term={r.th} className="space-y-2 py-4 first:pt-0 last:pb-0">
                    <div>
                      <p className="break-words font-medium text-gray-800 dark:text-white/90">{r.th}</p>
                      <p className={`text-theme-xs ${missing ? "text-warning-600 dark:text-orange-400" : "text-gray-500 dark:text-gray-400"}`}>
                        {r.th.length > MAX ? "ยาวเกิน 200 ตัวอักษร แก้คำแปลไม่ได้" : missing ? "ยังไม่มีคำแปลครบ" : saved?.updatedBy ? `แก้โดย ${saved.updatedBy}` : "ค่าเริ่มต้น"}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor={`po-tr-cn-${i}`}>中文</Label>
                        <Input id={`po-tr-cn-${i}`} value={r.cn} maxLength={MAX} disabled={r.th.length > MAX} onChange={e => edit(i, "cn", e.target.value)} />
                      </div>
                      <div>
                        <Label htmlFor={`po-tr-en-${i}`}>English</Label>
                        <Input id={`po-tr-en-${i}`} value={r.en} maxLength={MAX} disabled={r.th.length > MAX} onChange={e => edit(i, "en", e.target.value)} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </ModalBody>
        <ModalFooter>
          {error && <p role="alert" className="w-full text-sm text-error-600 sm:mr-auto sm:w-auto">{error}</p>}
          <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={onClose} disabled={busy}>ยกเลิก</Button>
          <Button size="sm" className="flex-1 sm:flex-none" onClick={() => void submit()} disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกคำแปล"}</Button>
        </ModalFooter>
      </ModalPanel>
    </Modal>
  );
}
