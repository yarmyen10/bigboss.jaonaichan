import { useState } from "react";
import { useMinWidth } from "../../hooks/useMinWidth";
import { ChevronDownIcon, CloseLineIcon, PlusIcon } from "../../icons";
import type { Bill2Order, Bill2Reward } from "../../interfaces/bill2.jaonaichan";
import { baht } from "../../utils/baht";
import Input from "../form/input/InputField";
import Label from "../form/Label";
import Button from "../ui/button/Button";
import { Modal } from "../ui/modal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../ui/modal/ModalSections";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../ui/table";

const NAME: Record<Bill2Reward["type"], string> = { gift: "ของรางวัล", freeShipping: "ฟรีค่าส่งไทย", discount: "ส่วนลด" };
const TYPE: Record<Bill2Reward["type"], string> = { gift: `🟣 ${NAME.gift}`, freeShipping: `🟣 ${NAME.freeShipping}`, discount: `🏷️ ${NAME.discount}` };
const REASON_MAX = 60;   // theme bill2_api.php REASON_MAX
const GIFT_MAX = 80;     // GIFT_MAX
const TH = "whitespace-nowrap px-2 py-3 text-theme-xs font-medium text-gray-500 first:pl-6 last:pr-6 dark:text-gray-400";
const TD = "px-2 py-3 text-theme-sm text-gray-700 first:pl-6 last:pr-6 dark:text-gray-300";
const BORDER = "border-b border-gray-100 dark:border-white/[0.05]";

interface Props {
  orders: Bill2Order[];
  rewardsOf: (order: Bill2Order) => Bill2Reward[];
  onChange: (order: Bill2Order, rewards: Bill2Reward[]) => void;
}

function AddDialog({ orders, rewardsOf, onChange, onClose }: Props & { onClose: () => void }) {
  const [id, setId] = useState("");
  const gifts = orders.some(o => o.gifts);   // an older server refuses them
  const [type, setType] = useState<Bill2Reward["type"]>(gifts ? "gift" : "freeShipping");
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const order = orders.find(o => String(o.id) === id);
  const twice = type === "freeShipping" && !!order && rewardsOf(order).some(r => r.type === "freeShipping");
  const add = () => {
    if (order) onChange(order, [...rewardsOf(order), type === "discount" ? { type, amount: Number(amount), reason: reason.trim() } : type === "gift" ? { type, amount: 0, reason: name.trim(), qty: Number(qty) } : { type, amount: 0, reason: "" }]);
    onClose();
  };
  return (
    <Modal isOpen onClose={onClose} className="m-4 max-w-lg">
      <div role="dialog" aria-modal="true" aria-labelledby="b2-reward-title">
        <ModalPanel>
          <ModalHeader><h2 id="b2-reward-title" className="text-lg font-semibold text-gray-800 dark:text-white/90">เพิ่มของรางวัล / ส่วนลด</h2></ModalHeader>
          <ModalBody className="space-y-4 text-sm text-gray-700 dark:text-gray-300">
            <div>
              <Label htmlFor="b2-reward-order">Member No. <span className="text-error-500">*</span></Label>
              <div className="relative">
                <select id="b2-reward-order" value={id} onChange={e => setId(e.target.value)} className="h-11 w-full appearance-none truncate rounded-lg border border-gray-300 bg-white px-4 py-2 pr-10 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
                  <option value="" disabled>เลือกลูกค้า</option>
                  {orders.map(o => <option key={o.id} value={o.id}>{o.memberNo || "—"} · {o.name} · {o.no}</option>)}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-gray-700 dark:text-gray-400" aria-hidden="true" />
              </div>
            </div>
            <div>
              <Label>ประเภท <span className="text-error-500">*</span></Label>
              <div role="group" aria-label="ประเภท" className="flex flex-wrap gap-2">
                {(Object.keys(TYPE) as Bill2Reward["type"][]).filter(t => gifts || t !== "gift").map(t => (
                  <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}
                    className={`h-10 rounded-lg border px-3 text-sm ${type === t ? "border-brand-500 bg-brand-50 font-medium text-brand-500 dark:bg-brand-500/15 dark:text-brand-400" : "border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.03]"}`}>
                    {TYPE[t]}
                  </button>
                ))}
              </div>
            </div>
            {type === "gift" ? (
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <Label htmlFor="b2-reward-name">ชื่อของรางวัล <span className="text-error-500">*</span></Label>
                  <Input id="b2-reward-name" maxLength={GIFT_MAX} value={name} onChange={e => setName(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="b2-reward-qty">จำนวน <span className="text-error-500">*</span></Label>
                  <Input id="b2-reward-qty" inputMode="numeric" maxLength={6} value={qty} onChange={e => setQty(e.target.value.replace(/\D/g, ""))} />
                </div>
              </div>
            ) : type === "freeShipping" ? (
              <p className="rounded-lg bg-gray-50 p-3 text-theme-sm dark:bg-white/[0.05]">ค่าส่งไทยทั้งบิลเป็น 0 ทั้งค่าจัดส่งในไทยและ Extra Shipping</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="b2-reward-amount">ส่วนลด (฿) <span className="text-error-500">*</span></Label>
                  <Input id="b2-reward-amount" inputMode="numeric" maxLength={6} placeholder="0" value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, ""))} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="b2-reward-reason">เหตุผล (ลูกค้าเห็น)</Label>
                  <Input id="b2-reward-reason" maxLength={REASON_MAX} value={reason} onChange={e => setReason(e.target.value)} />
                </div>
              </div>
            )}
          </ModalBody>
          <ModalFooter>
            {twice && <p role="alert" className="w-full text-theme-sm text-error-600 sm:mr-auto sm:w-auto">ออเดอร์นี้ฟรีค่าส่งไทยอยู่แล้ว</p>}
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={onClose}>ยกเลิก</Button>
            <Button size="sm" className="flex-1 sm:flex-none" disabled={!order || twice || (type === "discount" && !Number(amount)) || (type === "gift" && !(name.trim() && Number(qty)))} onClick={add}>เพิ่ม</Button>
          </ModalFooter>
        </ModalPanel>
      </div>
    </Modal>
  );
}

/** What single customers get on this round's Thai bill. Kept with the prices: a draft until the bills are published. */
export default function Bill2Rewards({ orders, rewardsOf, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const wide = useMinWidth(1024);
  const open = orders.filter(o => o.canReward);
  const given = orders.flatMap(o => rewardsOf(o).map((reward, i) => ({ key: `${o.id}/${i}`, o, i, reward })));
  const detail = (r: Bill2Reward) => (r.type === "gift" ? `${r.reason} × ${r.qty}` : r.reason);
  const value = (r: Bill2Reward) => (r.type === "discount" ? baht(-r.amount) : "ฟรี");
  const remove = (o: Bill2Order, i: number, r: Bill2Reward) => (o.canReward ? (
    <button type="button" aria-label={`ลบ ${NAME[r.type]} ${o.no}`} title="ลบ" onClick={() => onChange(o, rewardsOf(o).filter((_, at) => at !== i))}
      className="flex size-10 shrink-0 items-center justify-center rounded-lg text-error-600 hover:bg-error-50 dark:hover:bg-error-500/10">
      <CloseLineIcon className="size-5" aria-hidden="true" />
    </button>
  ) : <span className="shrink-0 whitespace-nowrap text-theme-xs text-gray-500 dark:text-gray-400">{o.state === "paid" ? "จ่ายแล้ว" : "แก้ไม่ได้แล้ว"}</span>);

  return (
    <div className="space-y-4 py-4">
      <div className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center sm:px-6">
        <p className="rounded-lg bg-brand-50 p-3 text-theme-sm text-brand-700 dark:bg-brand-500/15 dark:text-brand-400 sm:flex-1">เพิ่มให้ลูกค้ารายคน จะขึ้นในบิลไทยรอบนี้</p>
        <Button size="sm" startIcon={<PlusIcon className="size-4" aria-hidden="true" />} disabled={!open.length} onClick={() => setAdding(true)}>เพิ่มรายการ</Button>
      </div>
      {!given.length ? <p className="px-4 py-12 text-center text-sm text-gray-500 dark:text-gray-400 sm:px-6">ยังไม่มีรายการ</p> : wide ? (
        <Table>
          <TableHeader className={BORDER}>
            <TableRow>
              <TableCell isHeader className={`${TH} text-start`}>Member No.</TableCell>
              <TableCell isHeader className={`${TH} text-start`}>ประเภท</TableCell>
              <TableCell isHeader className={`${TH} text-start`}>รายละเอียด</TableCell>
              <TableCell isHeader className={`${TH} text-end`}>มูลค่า</TableCell>
              <TableCell isHeader className={TH}><span className="sr-only">ลบ</span></TableCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {given.map(({ key, o, i, reward }) => (
              <TableRow key={key} className={BORDER}>
                <TableCell className={TD}><b className="text-gray-800 dark:text-white/90">{o.memberNo || "—"}</b> {o.name}<span className="block text-theme-xs text-gray-500 dark:text-gray-400">{o.no}</span></TableCell>
                <TableCell className={`${TD} whitespace-nowrap`}>{TYPE[reward.type]}</TableCell>
                <TableCell className={`${TD} break-words`}>{detail(reward) || "–"}</TableCell>
                <TableCell className={`${TD} whitespace-nowrap text-end font-medium tabular-nums`}>{value(reward)}</TableCell>
                <TableCell className={TD}><div className="flex justify-end">{remove(o, i, reward)}</div></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <ul>
          {given.map(({ key, o, i, reward }) => (
            <li key={key} className={`${BORDER} flex items-center gap-3 px-4 py-3 text-theme-sm text-gray-700 dark:text-gray-300 sm:px-6`}>
              <div className="min-w-0 flex-1">
                <p className="break-words"><b className="text-gray-800 dark:text-white/90">{o.memberNo || "—"}</b> {o.name} <span className="text-theme-xs text-gray-500 dark:text-gray-400">{o.no}</span></p>
                <p className="break-words">{TYPE[reward.type]}{detail(reward) && ` · ${detail(reward)}`}</p>
              </div>
              <b className="shrink-0 font-medium tabular-nums">{value(reward)}</b>
              {remove(o, i, reward)}
            </li>
          ))}
        </ul>
      )}
      {adding && <AddDialog orders={open} rewardsOf={rewardsOf} onChange={onChange} onClose={() => setAdding(false)} />}
    </div>
  );
}
