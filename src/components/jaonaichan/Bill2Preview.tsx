import { useState } from "react";
import { useMinWidth } from "../../hooks/useMinWidth";
import { ChevronDownIcon, SearchOneIcon } from "../../icons";
import { BILL2_REASONS, feesPaid, type Bill2Line, type Bill2Order, type Bill2Part } from "../../interfaces/bill2.jaonaichan";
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
  new: ["light", "ลูกค้ายังไม่เห็น"], edited: ["warning", "แก้ไข รอเผยแพร่"], published: ["success", "ลูกค้าเห็นแล้ว"], verify: ["info", "ส่งสลิปแล้ว"], paid: ["primary", "จ่ายแล้ว"], packed: ["primary", "เริ่มแพ็คแล้ว"], waiting: ["light", "ยังค้างอยู่"],
};
const StateBadge = ({ order }: { order: Bill2Order }) => (
  <span className="flex flex-wrap gap-1">
    <Badge size="sm" color={STATE[order.state][0]}>{order.state === "packed" && order.amount < 0 ? "เริ่มแพ็คหรือโอนคืนแล้ว" : STATE[order.state][1]}</Badge>
    {order.extra !== null && <Badge size="sm" color="warning">เฉพาะของค้าง</Badge>}
  </span>
);
const billId = (o: Bill2Order) => (o.extra === null ? `${o.id}` : `${o.id}/${o.extra}`);

// the columns and rows of the customer's page (theme thank-you.php), in its order and with its words
const COLUMNS: [keyof Bill2Line & ("goods" | "extraItems" | "extraShipping" | "china" | "import"), string][] = [["goods", "ราคาสินค้า"], ["extraItems", "Extra Items"], ["extraShipping", "Extra Shipping Fee"], ["china", "ค่าส่งจีน"], ["import", "ค่านำเข้า"]];
const has = (o: Bill2Order, part: Bill2Part) => o.lines.some(l => l[part] > 0);
const isFree = (o: Bill2Order) => !!o.rewards?.some(r => r.type === "freeShipping");
const summary = (o: Bill2Order): [string, number][] => ([
  ["ราคาสินค้า", o.goods], ["Extra Items", o.extraItems], ["Extra Shipping", o.extraShipping], ["รวมค่าส่งจีน", o.china], ["รวมค่านำเข้า", o.import], ["ค่าส่งไทย", o.localShipping],
] as [string, number][]).filter(([label, n]) => (o.extra === null ? n > 0 || (label === "ค่าส่งไทย" && (isFree(o) || !o.lines.some(l => l.ship && !l.from))) : n > 0 && label !== "ราคาสินค้า"))   // an extra bill has neither: goods were paid with Bill 1, the parcel with Bill 2
  .concat(o.refundAmount ? [["คืนเงินค่าสินค้า", -o.refundAmount]] : [], (o.rewards ?? []).filter(r => r.type === "discount").map((r): [string, number] => [`🏷️ ส่วนลด${r.reason && ` · ${r.reason}`}`, -r.amount]), o.adjustment ? [[`ปรับยอด · ${o.adjustmentReason}`, o.adjustment]] : []);

/** One line of the bill per part, as the customer's page shows them: what ships carries the fees. */
const partsOf = (l: Bill2Line) => (["ship", "hold", "refund"] as const).filter(part => l[part] > 0).map(part => ({ part, qty: l[part], goods: Math.round(l.goods * l[part] / l.qty * 100) / 100 }));
const PART: Record<"hold" | "refund", { tag: (l: Bill2Line) => string; note: (l: Bill2Line) => string; tint: string; text: string }> = {
  hold: { tag: () => "🟠 ค้างจัดส่ง · ติดด่าน", note: l => (feesPaid(l, "hold") === l.hold ? "ไม่เก็บค่าส่งซ้ำ" : "ยังไม่เก็บค่าส่งและค่านำเข้า"), tint: "bg-warning-50 dark:bg-warning-500/10", text: "text-warning-700 dark:text-orange-400" },
  refund: { tag: l => `🔴 ${BILL2_REASONS[l.reason || "out"]} · คืนเงิน`, note: l => `คืนเงิน ${baht(-l.refundAmount)}`, tint: "bg-error-50 dark:bg-error-500/10", text: "text-error-700 dark:text-error-400" },
};
/** What the customer won, a row each. */
const prizesOf = (o: Bill2Order) => [
  ...(o.gifts ?? []).map(g => ({ name: g.reason, qty: g.qty, from: g.from, note: g.later ? "ฟรี · ส่งพร้อมของรอบหน้า" : "ฟรี" })),
  ...(isFree(o) ? [{ name: "ฟรีค่าส่งไทย", qty: 1, from: "", note: "ฟรี" }] : []),
];
const marks = (o: Bill2Order) => `${has(o, "hold") || o.lines.some(l => l.after?.hold) ? "🟠" : ""}${has(o, "refund") || o.afterAmount ? "🔴" : ""}${prizesOf(o).length ? "🟣" : ""}`;
const Amount = ({ n }: { n: number }) => <span className={`shrink-0 tabular-nums ${n < 0 ? "text-error-600" : ""}`}>{n < 0 ? `คืน ${baht(-n)}` : baht(n)}</span>;

function note(o: Bill2Order): string {
  if (o.locked) return "แสดงยอดที่ออกบิลไปแล้ว ยอดไม่เปลี่ยนตามค่าที่กรอก";
  if (o.state === "published") return "ลูกค้าเห็นบิลนี้แล้ว";
  return o.customerAmount === null ? "ตามที่กรอกอยู่ ลูกค้ายังไม่เห็น" : `ตามที่กรอกอยู่ ลูกค้ายังเห็นยอดเดิม ${baht(o.customerAmount)}`;
}

const Prize = ({ name, from }: { name: string; from: string }) => (
  <div className="flex min-h-12 min-w-0 flex-col justify-center">
    <p className="text-theme-xs font-semibold text-theme-purple-700 dark:text-theme-purple-500">🟣 ผู้โชคดีสุ่มรางวัล{from && ` · จากรอบ ${from}`}</p>
    <p className="break-words font-medium text-gray-800 dark:text-white/90">{name}</p>
  </div>
);

const TH = "whitespace-nowrap px-2 py-2 text-end text-theme-xs font-medium text-gray-500 dark:text-gray-400";
const LINE = "border-b border-gray-100 dark:border-white/[0.05]";

const Product = ({ line, part, free = feesPaid(line, part) }: { line: Bill2Line; part: Bill2Part; free?: number }) => (
  <div className="flex items-center gap-3">
    <Thumb src={line.image} />
    <div className="min-w-0">
      {part !== "ship" && <p className={`text-theme-xs font-semibold ${PART[part].text}`}>{PART[part].tag(line)}</p>}
      {part === "ship" && line.from && <p className="text-theme-xs font-semibold text-success-700 dark:text-success-400">🟢 จัดส่งเพิ่มเติม · จากรอบ {line.from}</p>}
      {free > 0 && <p className="text-theme-xs font-semibold text-success-700 dark:text-success-400">เก็บค่าส่งแล้ว{free < line[part] && ` ×${free}`}</p>}
      <p className="break-words font-medium text-gray-800 dark:text-white/90">{line.name}</p>
      {line.option && line.option !== "-" && <p className="break-words text-theme-xs text-gray-500 dark:text-gray-400">{line.option}</p>}
      {line.from && <p className="text-theme-xs text-gray-500 dark:text-gray-400">จากคำสั่งซื้อ {line.no}</p>}
      {part === "ship" && !!line.after?.hold && <p className={`text-theme-xs font-semibold ${PART.hold.text}`}>🟠 ค้างจัดส่ง ×{line.after.hold}</p>}
      {part === "ship" && !!line.after?.refund && <p className={`text-theme-xs font-semibold ${PART.refund.text}`}>🔴 คืนเงิน {baht(line.after.each * line.after.refund)} · {BILL2_REASONS[line.after.reason || "out"]} ×{line.after.refund}</p>}
    </div>
  </div>
);

/** What each member's Thai bill is: the lines and sums the customer's page shows, from the server. `incomplete` = a price is still missing. */
export default function Bill2Preview({ title, orders, incomplete, onRecall, onClose }: { title: string; orders: Bill2Order[]; incomplete: boolean; onRecall: (o: Bill2Order) => void; onClose: () => void }) {
  const [id, setId] = useState(billId(orders[0]));
  const [search, setSearch] = useState("");
  const wide = useMinWidth(1024);
  const at = Math.max(0, orders.findIndex(o => billId(o) === id));
  const o = orders[at];
  const s = search.trim().toLowerCase();
  const found = orders.filter(x => !s || `${x.memberNo} ${x.name} ${x.no}`.toLowerCase().includes(s));
  const step = (by: number) => setId(billId(orders[(at + by + orders.length) % orders.length]));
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
                    <li key={billId(x)}>
                      <button type="button" aria-current={x === o} onClick={() => setId(billId(x))} className={`w-full space-y-1 rounded-lg p-3 text-start text-theme-sm ${x === o ? "bg-brand-50 dark:bg-brand-500/15" : "hover:bg-gray-50 dark:hover:bg-white/[0.03]"}`}>
                        <span className="flex justify-between gap-2 font-medium text-gray-800 dark:text-white/90"><span>Member {x.memberNo || "—"} {marks(x)}</span><Amount n={x.amount} /></span>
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
                <select aria-label="เลือกสมาชิก" value={billId(o)} onChange={e => setId(e.target.value)} className="h-11 w-full appearance-none truncate rounded-lg border border-gray-300 bg-white px-4 py-2 pr-10 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
                  {orders.map(x => <option key={billId(x)} value={billId(x)}>Member {x.memberNo || "—"} {marks(x)} · {x.name} · {x.no}{x.extra !== null && " (ของค้าง)"} · {x.amount < 0 ? `คืน ${baht(-x.amount)}` : baht(x.amount)}</option>)}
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
                    {o.lines.flatMap(l => partsOf(l).map(({ part, qty, goods }) => (
                      <tr key={`${l.itemId}${part}`} className={`${LINE} ${part === "ship" ? "" : PART[part].tint}`}>
                        <td className="py-2"><Product line={l} part={part} /></td>
                        <td className="px-2 py-2 text-end tabular-nums">×{qty}</td>
                        <td className="px-2 py-2 text-end tabular-nums">{baht(goods)}</td>
                        {part === "ship" ? COLUMNS.slice(1).map(([field, label]) => <td key={label} className="px-2 py-2 text-end tabular-nums">{baht(l[field])}</td>)
                          : <td colSpan={4} className={`px-2 py-2 text-end font-medium tabular-nums ${PART[part].text}`}>{PART[part].note(l)}</td>}
                      </tr>
                    )))}
                    {prizesOf(o).map((p, i) => (
                      <tr key={`prize${i}`} className={`${LINE} bg-theme-purple-50 dark:bg-theme-purple-500/10`}>
                        <td className="py-2 pl-3"><Prize name={p.name} from={p.from} /></td>
                        <td className="px-2 py-2 text-end tabular-nums">×{p.qty}</td>
                        <td className="px-2 py-2 text-end">–</td>
                        <td colSpan={4} className="px-2 py-2 text-end font-medium text-theme-purple-700 dark:text-theme-purple-500">{p.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <ul>
                  {o.lines.flatMap(l => partsOf(l).map(({ part, qty, goods }) => (
                    <li key={`${l.itemId}${part}`} className={`${LINE} space-y-2 py-3 text-theme-sm text-gray-700 dark:text-gray-300 ${part === "ship" ? "" : `px-3 ${PART[part].tint}`}`}>
                      <Product line={l} part={part} />
                      <dl className="space-y-1">
                        <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">จำนวน</dt><dd className="tabular-nums">×{qty}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">ราคาสินค้า</dt><dd className="tabular-nums">{baht(goods)}</dd></div>
                        {part === "ship" && COLUMNS.slice(1).map(([field, label]) => <div key={label} className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">{label}</dt><dd className="tabular-nums">{baht(l[field])}</dd></div>)}
                      </dl>
                      {part !== "ship" && <p className={`text-end font-medium tabular-nums ${PART[part].text}`}>{PART[part].note(l)}</p>}
                    </li>
                  )))}
                  {prizesOf(o).map((p, i) => <li key={`prize${i}`} className={`${LINE} flex items-center justify-between gap-3 bg-theme-purple-50 p-3 text-theme-sm dark:bg-theme-purple-500/10`}><Prize name={p.name} from={p.from} /><span className="shrink-0 text-end font-medium text-theme-purple-700 dark:text-theme-purple-500"><span className="block tabular-nums">×{p.qty}</span>{p.note}</span></li>)}
                </ul>
              )}
              <dl aria-label="สรุปยอด" className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
                {summary(o).map(([label, n], i) => <div key={i} className="flex justify-between gap-3"><dt className="min-w-0 break-words">{label}</dt><dd className="shrink-0 tabular-nums">{label === "ค่าส่งไทย" && !n ? (isFree(o) ? "ส่งฟรี" : "ไม่เก็บ") : baht(n)}</dd></div>)}
                <div className="flex justify-between gap-3 rounded-lg bg-gray-50 p-3 text-base font-semibold text-gray-800 dark:bg-white/[0.05] dark:text-white/90"><dt>{o.amount < 0 ? "ยอดที่ร้านต้องคืนให้ลูกค้า" : o.amount ? "รวมทั้งหมด" : "รวมทั้งหมด · ไม่ต้องชำระ"}</dt><dd className={`tabular-nums ${o.amount < 0 ? "text-error-600" : ""}`}>{baht(Math.abs(o.amount))}</dd></div>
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
