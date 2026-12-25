import { useState } from "react";
import { useMinWidth } from "../../hooks/useMinWidth";
import { ChevronDownIcon, SearchOneIcon } from "../../icons";
import type { Bill2Line, Bill2Order } from "../../interfaces/bill2.jaonaichan";
import { baht } from "../../utils/baht";
import Input from "../form/input/InputField";
import Badge, { type BadgeColor } from "../ui/badge/Badge";
import Button from "../ui/button/Button";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import { CatIcon } from "../ui/PetIcons";

export function Thumb({ src }: { src: string }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 dark:bg-white/[0.05]">
      {src ? <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" /> : <CatIcon className="text-2xl" />}
    </span>
  );
}

const STATE: Record<Bill2Order["state"], [BadgeColor, string]> = {
  new: ["light", "ลูกค้ายังไม่เห็น"], edited: ["warning", "แก้ไข รอเผยแพร่"], published: ["success", "ลูกค้าเห็นแล้ว"], verify: ["info", "ส่งสลิปแล้ว"], paid: ["primary", "จ่ายแล้ว"],
};
const StateBadge = ({ order }: { order: Bill2Order }) => <Badge size="sm" color={STATE[order.state][0]}>{STATE[order.state][1]}</Badge>;

// the columns and rows of the customer's page (theme thank-you.php), in its order and with its words
const COLUMNS: [keyof Bill2Line & ("goods" | "extraItems" | "extraShipping" | "china" | "import"), string][] = [["goods", "ราคาสินค้า"], ["extraItems", "Extra Items"], ["extraShipping", "Extra Shipping Fee"], ["china", "ค่าส่งจีน"], ["import", "ค่านำเข้า"]];
const summary = (o: Bill2Order): [string, number][] => ([
  ["ราคาสินค้า", o.goods], ["Extra Items", o.extraItems], ["Extra Shipping", o.extraShipping], ["รวมค่าส่งจีน", o.china], ["รวมค่านำเข้า", o.import], ["ค่าส่งไทย", o.localShipping],
] as [string, number][]).filter(([, n]) => n > 0).concat(o.adjustment ? [[`ปรับยอด · ${o.adjustmentReason}`, o.adjustment]] : []);

function note(o: Bill2Order): string {
  if (o.state === "paid" || o.state === "verify") return "แสดงยอดที่ออกบิลไปแล้ว ยอดไม่เปลี่ยนตามค่าที่กรอก";
  if (o.state === "published") return "ลูกค้าเห็นบิลนี้แล้ว";
  return o.customerAmount === null ? "ตามที่กรอกอยู่ ลูกค้ายังไม่เห็น" : `ตามที่กรอกอยู่ ลูกค้ายังเห็นยอดเดิม ${baht(o.customerAmount)}`;
}

const TH = "whitespace-nowrap px-2 py-2 text-end text-theme-xs font-medium text-gray-500 dark:text-gray-400";
const LINE = "border-b border-gray-100 dark:border-white/[0.05]";

const Product = ({ line }: { line: Bill2Line }) => (
  <div className="flex items-center gap-3">
    <Thumb src={line.image} />
    <div className="min-w-0">
      <p className="break-words font-medium text-gray-800 dark:text-white/90">{line.name}</p>
      {line.option && line.option !== "-" && <p className="break-words text-theme-xs text-gray-500 dark:text-gray-400">{line.option}</p>}
    </div>
  </div>
);

/** What each member's Thai bill is: the lines and sums the customer's page shows, from the server. `incomplete` = a price is still missing. */
export default function Bill2Preview({ title, orders, incomplete, onRecall, onClose }: { title: string; orders: Bill2Order[]; incomplete: boolean; onRecall: (o: Bill2Order) => void; onClose: () => void }) {
  const [id, setId] = useState(orders[0].id);
  const [search, setSearch] = useState("");
  const wide = useMinWidth(1024);
  const at = Math.max(0, orders.findIndex(o => o.id === id));
  const o = orders[at];
  const s = search.trim().toLowerCase();
  const found = orders.filter(x => !s || `${x.memberNo} ${x.name} ${x.no}`.toLowerCase().includes(s));
  const step = (by: number) => setId(orders[(at + by + orders.length) % orders.length].id);
  const open = o.state === "new" || o.state === "edited";

  return (
    <Modal isOpen onClose={onClose} className="m-4 max-w-5xl">
      <div role="dialog" aria-modal="true" aria-labelledby="b2-preview-title">
        <ModalPanel>
          <ModalHeader><h2 id="b2-preview-title" className="break-words text-lg font-semibold text-gray-800 dark:text-white/90">ตัวอย่างบิล 2 · {title}</h2></ModalHeader>
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {wide ? (
              <div className="flex w-72 shrink-0 flex-col gap-3 border-r border-gray-100 p-4 dark:border-white/[0.05]">
                <div className="relative">
                  <span className="absolute left-4 top-1/2 z-1 -translate-y-1/2 text-gray-500 dark:text-gray-400"><SearchOneIcon /></span>
                  <Input aria-label="ค้นหาสมาชิก" placeholder="Member No. / ชื่อ / ORD" value={search} className="pl-11" onChange={e => setSearch(e.target.value)} />
                </div>
                <ul aria-label="สมาชิก" className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                  {found.map(x => (
                    <li key={x.id}>
                      <button type="button" aria-current={x.id === o.id} onClick={() => setId(x.id)} className={`w-full space-y-1 rounded-lg p-3 text-start text-theme-sm ${x.id === o.id ? "bg-brand-50 dark:bg-brand-500/15" : "hover:bg-gray-50 dark:hover:bg-white/[0.03]"}`}>
                        <span className="flex justify-between gap-2 font-medium text-gray-800 dark:text-white/90"><span>Member {x.memberNo || "—"}</span><span className="tabular-nums">{baht(x.amount)}</span></span>
                        <span className="block break-words text-theme-xs text-gray-500 dark:text-gray-400">{x.name} · {x.no}</span>
                        <StateBadge order={x} />
                      </button>
                    </li>
                  ))}
                  {!found.length && <li className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">ไม่พบสมาชิก</li>}
                </ul>
              </div>
            ) : (
              <div className="relative p-4 pb-0 sm:px-6">
                <select aria-label="เลือกสมาชิก" value={o.id} onChange={e => setId(Number(e.target.value))} className="h-11 w-full appearance-none truncate rounded-lg border border-gray-300 bg-white px-4 py-2 pr-10 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
                  {orders.map(x => <option key={x.id} value={x.id}>Member {x.memberNo || "—"} · {x.name} · {x.no} · {baht(x.amount)}</option>)}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute bottom-3 right-8 size-5 text-gray-700 dark:text-gray-400" aria-hidden="true" />
              </div>
            )}
            <ModalBody className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-theme-sm text-gray-500 dark:text-gray-400">
                <StateBadge order={o} />
                <span className="min-w-0 break-words">{o.no} · {o.name} · {note(o)}</span>
              </div>
              {o.block && <p className="text-theme-sm text-warning-600 dark:text-orange-400">{o.block}</p>}
              {open && incomplete && <p className="text-theme-sm text-error-600">ยังระบุราคาไม่ครบ ยอดนี้ยังไม่ใช่ยอดจริง</p>}
              {wide ? (
                <table className="w-full text-theme-sm text-gray-700 dark:text-gray-300">
                  <thead><tr className={LINE}><th className={`${TH} text-start`}>สินค้า</th><th className={TH}>จำนวน</th>{COLUMNS.map(([, label]) => <th key={label} className={TH}>{label}</th>)}</tr></thead>
                  <tbody>
                    {o.lines.map(l => (
                      <tr key={l.itemId} className={LINE}>
                        <td className="py-2"><Product line={l} /></td>
                        <td className="px-2 py-2 text-end tabular-nums">×{l.qty}</td>
                        {COLUMNS.map(([field, label]) => <td key={label} className="px-2 py-2 text-end tabular-nums">{baht(l[field])}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <ul>
                  {o.lines.map(l => (
                    <li key={l.itemId} className={`${LINE} space-y-2 py-3 text-theme-sm text-gray-700 dark:text-gray-300`}>
                      <Product line={l} />
                      <dl className="space-y-1">
                        <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">จำนวน</dt><dd className="tabular-nums">×{l.qty}</dd></div>
                        {COLUMNS.map(([field, label]) => <div key={label} className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">{label}</dt><dd className="tabular-nums">{baht(l[field])}</dd></div>)}
                      </dl>
                    </li>
                  ))}
                </ul>
              )}
              <dl aria-label="สรุปยอด" className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
                {summary(o).map(([label, n]) => <div key={label} className="flex justify-between gap-3"><dt className="min-w-0 break-words">{label}</dt><dd className="tabular-nums">{baht(n)}</dd></div>)}
                <div className="flex justify-between gap-3 rounded-lg bg-gray-50 p-3 text-base font-semibold text-gray-800 dark:bg-white/[0.05] dark:text-white/90"><dt>รวมทั้งหมด</dt><dd className="tabular-nums">{baht(o.amount)}</dd></div>
              </dl>
            </ModalBody>
          </div>
          <ModalFooter>
            {o.canRecall && <Button variant="outline" size="sm" className="w-full sm:mr-auto sm:w-auto" onClick={() => onRecall(o)}>ดึงบิลนี้กลับเป็นร่าง</Button>}
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" disabled={orders.length < 2} onClick={() => step(-1)}>← ก่อนหน้า</Button>
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" disabled={orders.length < 2} onClick={() => step(1)}>ถัดไป →</Button>
          </ModalFooter>
        </ModalPanel>
      </div>
    </Modal>
  );
}
