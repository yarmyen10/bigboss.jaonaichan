import { useState } from "react";
import type { RowLine } from "../../hooks/jaonaichan/useBill2Round";
import { useMinWidth } from "../../hooks/useMinWidth";
import { BILL2_REASONS, feesPaid, type Bill2AfterLines, type Bill2Order, type Bill2Reason, type Bill2Row, type Bill2Split } from "../../interfaces/bill2.jaonaichan";
import { baht } from "../../utils/baht";
import Input from "../form/input/InputField";
import Label from "../form/Label";
import Badge from "../ui/badge/Badge";
import Button from "../ui/button/Button";
import { Modal } from "../ui/modal";
import { AlertModal } from "../ui/modal/AlertModal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";

const SELECT = "h-11 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";
const TH = "px-1 py-2 text-theme-xs font-medium text-gray-500 dark:text-gray-400 sm:px-2";
const TD = "px-1 py-2 sm:px-2";
const CELL = "px-2! text-end";

export function ReasonSelect({ value, label, className = "", onChange }: { value: Bill2Reason | ""; label: string; className?: string; onChange: (reason: Bill2Reason) => void }) {
  return (
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value as Bill2Reason)} className={`${SELECT} ${className}`}>
      {value === "" && <option value="" disabled>หลายเหตุผล</option>}
      {Object.entries(BILL2_REASONS).map(([code, text]) => <option key={code} value={code}>{text}</option>)}
    </select>
  );
}

interface Draft { hold: string; refund: string; reason: Bill2Reason }
const count = (text: string) => (/^\d{1,6}$/.test(text) ? Number(text) : text === "" ? 0 : NaN);
const shipped = (line: RowLine, d: Draft) => line.qty - count(d.hold) - count(d.refund);
/** Its bill is paid, but pieces that are not packed yet can be refunded or held back. */
const isPaid = (line: RowLine) => !!line.order.canRefund && !!line.after;
/** Of the pieces in ค้าง / คืนเงิน, those held or refunded after the bill was paid; the others are on the bill. */
const afterOf = (line: RowLine, d: Draft, part: "hold" | "refund") => count(d[part]) - (line[part] - line.after![part]);
const optionOf = (line: RowLine) => (line.option === "-" ? "" : line.option);

/**
 * Who of one row gets the pieces. `lines` = who keeps one longest first. Bills that were paid, sent a slip or are being packed are shown and stay as they are;
 * of a paid one the pieces that are not packed yet can be refunded or held back: onRefund, at once and not with the draft, so it is asked first.
 * Saving fixes the whole row by hand: from then on the Purchase Order does not move it.
 */
export default function Bill2SplitDialog({ row, lines, onSave, onRefund, onClose }: { row: Bill2Row; lines: RowLine[]; onSave: (split: [number, Bill2Split][]) => void; onRefund: (changes: { order: Bill2Order; lines: Bill2AfterLines }[], done: string) => void; onClose: () => void }) {
  const wide = useMinWidth(640);
  const open = lines.filter(l => !l.locked), paid = lines.filter(isPaid);
  const options = [...new Set(open.map(optionOf))];
  const [draft, setDraft] = useState<Record<number, Draft>>(() => Object.fromEntries([...open, ...paid].map(l => [l.itemId, { hold: String(l.hold), refund: String(l.refund), reason: (l.after ? l.after.reason : l.reason) || "out" }])));
  const [option, setOption] = useState<string | null>(null);   // null = every option of the row
  const total = (part: "hold" | "refund", of = open) => String(of.reduce((n, l) => n + l[part], 0));
  const [want, setWant] = useState({ hold: total("hold"), refund: total("refund") });
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);

  const set = (line: RowLine, change: Partial<Draft>) => { setError(""); setDraft(old => ({ ...old, [line.itemId]: { ...old[line.itemId], ...change } })); };
  const scope = option === null ? open : open.filter(l => optionOf(l) === option);

  const arrange = () => {
    let refund = count(want.refund), hold = count(want.hold);
    if (!(refund + hold <= scope.reduce((n, l) => n + l.qty, 0))) return setError("จำนวนค้าง + คืนเงิน มากกว่าที่สั่ง");
    const next = { ...draft };
    for (const l of [...scope].reverse()) {   // whoever paid last goes without first: refunded, then held
      const r = Math.min(refund, l.qty), h = Math.min(hold, l.qty - r);
      refund -= r;
      hold -= h;
      next[l.itemId] = { ...next[l.itemId], refund: String(r), hold: String(h) };
    }
    setError("");
    setDraft(next);
  };
  const bad = (l: RowLine) => {
    const d = draft[l.itemId];
    if (!isPaid(l)) return !(shipped(l, d) >= 0);
    const hold = afterOf(l, d, "hold"), refund = afterOf(l, d, "refund");
    return !(hold >= 0 && refund >= 0 && hold + refund <= l.after!.max);
  };
  const changed = paid.map(l => {
    const d = draft[l.itemId], hold = afterOf(l, d, "hold"), refund = afterOf(l, d, "refund");
    return { l, hold, refund, reason: refund ? d.reason : "" as const, by: { hold: hold - l.after!.hold, refund: refund - l.after!.refund } };
  }).filter(c => c.by.hold || c.by.refund || c.reason !== (c.refund ? c.l.after!.reason : ""));
  const asked = ([["refund", 1, "คืนเงิน"], ["refund", -1, "ยกเลิกการคืนเงิน"], ["hold", 1, "ค้างส่ง"], ["hold", -1, "ยกเลิกค้างส่ง"]] as const).map(([part, sign, label]) => {
    const list = changed.filter(c => c.by[part] * sign > 0), sum = (of: (c: typeof changed[number]) => number) => list.reduce((n, c) => n + Math.abs(c.by[part]) * of(c), 0);
    return { label, late: sign > 0 ? "หลังจ่ายบิลไทย" : "", list, part, value: part === "refund" ? baht(sum(c => c.l.after!.each)) : `${sum(() => 1)} ชิ้น` };
  }).filter(a => a.list.length);
  const title = asked.map(a => `${a.label}${a.late} ${a.value}`).join(" · ") || "เปลี่ยนเหตุผลคืนเงิน";
  const save = () => {
    if (open.some(bad)) return setError("มากกว่าจำนวนที่สั่ง");
    if (paid.some(bad)) return setError("คนที่จ่ายบิลไทยแล้ว คืนเงินหรือค้างได้เฉพาะชิ้นที่ยังไม่แพ็ค");
    if (changed.length) setAsking(true); else finish();
  };
  const finish = () => {
    const split = open.map((l): [number, Bill2Split] => {
      const d = draft[l.itemId], refund = count(d.refund);
      return [l.itemId, { ship: shipped(l, d), hold: count(d.hold), refund, reason: refund ? d.reason : "" }];
    });
    const same = open.every((l, i) => !l.stale && (["ship", "hold", "refund", "reason"] as const).every(k => split[i][1][k] === l[k]));
    if (!same) onSave(split);
    onClose();
    const orders = [...new Set(changed.map(c => c.l.order))];
    if (orders.length) onRefund(orders.map(order => ({ order, lines: Object.fromEntries(changed.filter(c => c.l.order === order).map(c => [c.l.itemId, { refund: c.refund, seen: c.l.after!.refund, hold: c.hold, seenHold: c.l.after!.hold, reason: c.reason }])) })), title);
  };
  /** How many pieces of a line give back the price, and what goes back for those whose fees are paid: refunded here after the bill was paid, or held back from such a bill of an earlier round. */
  const backOf = (l: RowLine) => {
    if (l.after) return { n: l.refund - l.after.refund, paid: (isPaid(l) ? Math.max(0, afterOf(l, draft[l.itemId], "refund")) || 0 : l.after.refund) * l.after.each };
    if (l.locked) {
      const free = feesPaid(l, "refund"), n = l.refund - free;
      return { n, paid: free && l.refundAmount - n * row.price };
    }
    const d = draft[l.itemId], refund = count(d.refund) || 0, free = feesPaid({ paid: l.paid, ship: shipped(l, d) || 0, hold: 0, refund }, "refund");
    return { n: refund - free, paid: free * (l.each ?? 0) };
  };
  const refunded = lines.reduce((n, l) => n + backOf(l).n, 0), owed = lines.reduce((n, l) => n + backOf(l).paid, 0);

  const reason = (l: RowLine) => <ReasonSelect value={draft[l.itemId].reason} label={`เหตุผลคืนเงิน ${l.no}`} className="w-full" onChange={r => set(l, { reason: r })} />;
  const cell = (l: RowLine, part: "hold" | "refund", label: string) => (l.locked && !isPaid(l) ? <span className="tabular-nums">{l[part]}</span>
    : <div className="ml-auto w-14 sm:w-16"><Input inputMode="numeric" aria-label={`${label} ${l.no}${optionOf(l) && ` ${optionOf(l)}`}`} className={CELL} value={draft[l.itemId][part]} error={bad(l)} onFocus={e => e.target.select()} onChange={e => set(l, { [part]: e.target.value.trim() })} /></div>);

  return (
    <>
    <Modal isOpen onClose={() => { if (!asking) onClose(); }} className="m-4 max-w-2xl">
      <div role="dialog" aria-modal="true" aria-labelledby="b2-split-title">
        <ModalPanel>
          <ModalHeader><h2 id="b2-split-title" className="break-words text-lg font-semibold text-gray-800 dark:text-white/90">{row.sku && `${row.sku} · `}{row.name}</h2></ModalHeader>
          <ModalBody className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
            {open.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-gray-100 p-3 dark:bg-white/[0.05]">
                  <p className="w-full sm:w-auto sm:flex-1">ของไม่พอ ใส่จำนวนรวมแล้วให้ระบบจัดให้</p>
                  {options.length > 1 && (
                    <select aria-label="ตัวเลือกที่จะจัด" value={option === null ? "all" : `=${option}`} onChange={e => {
                      const to = e.target.value === "all" ? null : e.target.value.slice(1), of = to === null ? open : open.filter(l => optionOf(l) === to);
                      setOption(to);
                      setWant({ hold: total("hold", of), refund: total("refund", of) });
                    }} className={`${SELECT} w-full min-w-0 sm:w-40`}>
                      <option value="all">ทุกตัวเลือก</option>
                      {options.map(o => <option key={o} value={`=${o}`}>{o}</option>)}
                    </select>
                  )}
                  {([["hold", "ค้าง"], ["refund", "คืนเงิน"]] as const).map(([part, label]) => (
                    <div key={part} className="flex items-center gap-2 [&>label]:mb-0">
                      <Label htmlFor={`b2-want-${part}`}>{label}</Label>
                      <div className="w-16"><Input id={`b2-want-${part}`} inputMode="numeric" className={CELL} value={want[part]} onFocus={e => e.target.select()} onChange={e => setWant({ ...want, [part]: e.target.value.trim() })} /></div>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" className="ml-auto" onClick={arrange}>จัดให้</Button>
                </div>
                <p className="text-theme-xs text-gray-500 dark:text-gray-400">จ่ายบิลจีนก่อนได้ของก่อน คนที่จ่ายหลังสุดถูกคืนเงินหรือค้างก่อน</p>
              </div>
            )}
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 dark:border-white/[0.05]">
                  <th className={`${TH} text-start`}>Member No.</th>
                  {wide && <th className={`${TH} text-start`}>จ่ายบิลจีน</th>}
                  <th className={`${TH} text-end`}>{row.from ? "รอส่ง" : "สั่ง"}</th><th className={`${TH} text-end`}>ส่ง</th><th className={`${TH} text-end`}>ค้าง</th><th className={`${TH} text-end`}>คืนเงิน</th>
                  {wide && <th className={`${TH} w-36 text-start`}>เหตุผล</th>}
                </tr>
              </thead>
              {lines.map(l => {
                const d = draft[l.itemId], ship = l.locked && !isPaid(l) ? l.ship : shipped(l, d), pays = isPaid(l) ? afterOf(l, d, "refund") > 0 : !l.locked && count(d.refund) > 0;
                return (
                  <tbody key={`${l.itemId}/${l.order.id}/${l.order.extra}`} className="border-b border-gray-100 dark:border-white/[0.05]">
                    <tr>
                      <td className={TD}>
                        <p className="font-semibold text-gray-800 dark:text-white/90">{l.order.memberNo || "—"}</p>
                        <p className="break-words text-theme-xs text-gray-500 dark:text-gray-400">{[optionOf(l), l.no].filter(Boolean).join(" · ")}{l.no !== l.order.no && ` → บิล 2 ของ ${l.order.no}`}</p>
                        {l.stale && <p className="text-theme-xs text-error-600">จำนวนที่สั่งเปลี่ยนแล้ว กรุณาจัดใหม่</p>}
                        {!!l.paid && <Badge size="sm" color="success">เก็บค่าส่งแล้ว{l.paid < l.qty && ` ×${l.paid}`}</Badge>}
                        {isPaid(l) ? <Badge size="sm" color="primary">{l.order.state !== "packed" ? "จ่ายบิลไทยแล้ว" : l.order.amount < 0 ? "เริ่มแพ็คหรือโอนคืนแล้ว" : "เริ่มแพ็คแล้ว"}</Badge> : l.locked && <p className="text-theme-xs text-gray-500 dark:text-gray-400">จ่ายแล้ว / ออกบิลแล้ว แก้ไม่ได้</p>}
                      </td>
                      {wide && <td className={`${TD} whitespace-nowrap text-theme-xs text-gray-500 dark:text-gray-400`}>{new Date(l.paidAt).toLocaleString("en-GB", { timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "")}</td>}
                      <td className={`${TD} text-end tabular-nums`}>{l.qty}</td>
                      <td className={`${TD} text-end font-semibold tabular-nums ${ship >= 0 ? "" : "text-error-600"}`}>{Number.isNaN(ship) ? "–" : ship}</td>
                      <td className={`${TD} text-end`}>{cell(l, "hold", "ค้าง")}</td>
                      <td className={`${TD} text-end`}>{cell(l, "refund", "คืนเงิน")}</td>
                      {wide && <td className={TD}>{pays ? reason(l) : l.locked && l.reason ? BILL2_REASONS[l.reason] : "–"}</td>}
                    </tr>
                    {!wide && pays && <tr><td colSpan={5} className="px-1 pb-2">{reason(l)}</td></tr>}
                  </tbody>
                );
              })}
            </table>
            <p className="flex justify-between gap-3"><span>คืนเงินตามราคาสินค้า</span><b className="tabular-nums">{baht(refunded * row.price)}</b></p>
            {(paid.length > 0 || owed > 0) && <p className="flex justify-between gap-3"><span>คืนเงินคนที่จ่ายบิลไทยแล้ว (ราคาสินค้า + ค่าส่ง + ค่านำเข้า)</span><b className="tabular-nums">{baht(owed)}</b></p>}
            {(paid.length > 0 || lines.some(l => l.paid)) && <p className="text-theme-xs text-gray-500 dark:text-gray-400">คนที่จ่ายแล้วและของค้าง: ส่งรอบหน้า ไม่เก็บค่าส่งซ้ำ</p>}
          </ModalBody>
          <ModalFooter>
            {error && <p role="alert" className="w-full text-sm text-error-600 sm:mr-auto sm:w-auto">{error}</p>}
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={onClose}>ยกเลิก</Button>
            <Button size="sm" className="flex-1 sm:flex-none" disabled={!open.length && !paid.length} onClick={save}>บันทึก</Button>
          </ModalFooter>
        </ModalPanel>
      </div>
    </Modal>
    <AlertModal
      isOpen={asking}
      onClose={() => setAsking(false)}
      title={`${title}?`}
      message={[...asked.map(a => `${a.label} ${a.value}: ${a.list.map(c => `Member ${c.l.order.memberNo || "—"} (${c.l.no}) ${Math.abs(c.by[a.part])} ชิ้น`).join(", ")}`), "มีผลทันที ลูกค้าเห็นในบิล และชิ้นที่คืนเงินหรือค้างไม่ต้องแพ็ค ยอดบิลที่จ่ายแล้วไม่เปลี่ยน"].join(" · ")}
      confirmLabel="ยืนยัน"
      cancelLabel="ยกเลิก"
      onConfirm={finish}
    />
    </>
  );
}
