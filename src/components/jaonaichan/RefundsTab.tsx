import { useEffect, useState } from "react";
import type { OrderRefundRow } from "../../interfaces/order.jaonaichan";
import { useMinWidth } from "../../hooks/useMinWidth";
import { CopyIcon } from "../../icons";
import { baht } from "../../utils/baht";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../ui/table";
import Button from "../ui/button/Button";
import { typeLabel } from "./OrderListTable";
import { fmtDateTime } from "./OrderDetails";
import { REFUND_LIGHT, REFUND_PRIMARY, type RefundTarget } from "./RefundDoneDialog";

const TH = "px-3 py-3 text-start text-theme-xs font-medium whitespace-nowrap text-gray-400";
const TH_END = TH.replace("text-start", "text-end");   // both classes together: text-start wins
const TD = "px-3 py-3 text-theme-sm whitespace-nowrap";
const SUB = "text-theme-xs text-gray-400";   // prototype .dt

const LIGHT = "border-brand-100 bg-white text-brand-500 hover:bg-brand-50 dark:border-brand-800 dark:bg-gray-800 dark:text-brand-400";
const COPIED = "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/15 dark:text-success-400";

// what the page says after a copy: [done, failed]
const NUMBER = ["คัดลอกเลขบัญชีแล้ว", "คัดลอกไม่สำเร็จ กรุณาเลือกเลขบัญชีแล้วคัดลอกเอง"], MESSAGE = ["คัดลอกข้อความพร้อมลิงก์แล้ว วางใน LINE ได้เลย", "คัดลอกข้อความไม่สำเร็จ กรุณาลองใหม่"];

// to paste into LINE: nothing is sent from here
const messageOf = (i: OrderRefundRow) => `สวัสดีค่ะ คุณ${i.name || i.username} 🐾
ออเดอร์ ${i.no} มียอดคืนเงิน ${baht(i.amount)}
รบกวนแจ้งบัญชีรับเงินคืนที่ลิงก์นี้นะคะ ${i.link}`;

function CopyButton({ text, says, label, children, onCopied }: { text: string; says: string[]; label: string; children: string; onCopied: Props["onCopied"] }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () => navigator.clipboard.writeText(text).then(() => { setCopied(true); onCopied(true, says[0]); }, () => onCopied(false, says[1]));
  return (
    <button type="button" aria-label={label} onClick={() => void copy()} className={`${REFUND_LIGHT} ${copied ? COPIED : LIGHT}`}>
      {copied ? "✓ คัดลอกแล้ว" : <><CopyIcon className="size-4 -scale-y-100" aria-hidden="true" />{children}</>}
    </button>
  );
}

interface Props {
  items: OrderRefundRow[] | null;     // null = not loaded yet
  isLoading: boolean;
  loadError: boolean;
  searching: boolean;                 // a search or a date is on: the empty state says "not found" instead of "none yet"
  onRetry: () => void;
  onView: (orderId: number) => void;  // opens the order drawer
  onAccount: (t: RefundTarget) => void;
  onTransfer: (t: RefundTarget) => void;
  onCopied: (ok: boolean, message: string) => void;
}

// The "รอคืนเงิน" tab (card #89, business-rules §8): what the shop owes its customers, and what an admin has transferred.
export default function RefundsTab({ items, isLoading, loadError, searching, onRetry, onView, onAccount, onTransfer, onCopied }: Props) {
  const isLg = useMinWidth(1024);   // ADR rule 10: table from lg, cards below
  const [sub, setSub] = useState<"wait" | "done">("wait");
  const of = (key: "wait" | "done") => (items ?? []).filter(i => (i.state === "done") === (key === "done"));
  const rows = of(sub);
  const total = Math.round(rows.reduce((s, i) => s + i.amount * 100, 0)) / 100;

  const orderNo = (i: OrderRefundRow) => (
    <button type="button" aria-label={`ดู ${i.no}`} onClick={e => { e.stopPropagation(); onView(i.order_id); }} className="font-semibold text-gray-800 hover:text-brand-500 dark:text-white/90">{i.no}</button>
  );
  const account = (i: OrderRefundRow) => i.account ? (
    <div className="flex items-center justify-between gap-2.5">
      <div className="min-w-0">
        <p data-refund-no className="font-semibold text-gray-800 dark:text-white/90">{i.account.no ?? "—"}</p>
        <p className={`break-words ${SUB}`}>{i.account.bank} · {i.account.name}</p>
      </div>
      {i.account.no && <CopyButton text={i.account.no} says={NUMBER} label={`คัดลอกเลขบัญชี ${i.account.no}`} onCopied={onCopied}>คัดลอก</CopyButton>}
    </div>
  ) : i.state === "done" ? "—" : <span className="font-semibold text-warning-700 dark:text-warning-400">รอลูกค้าแจ้งเลขบัญชี</span>;
  const action = (i: OrderRefundRow) => {
    const target = { id: i.order_id, username: i.username, refund: i };
    if (i.state === "done") return <span className={SUB}>{fmtDateTime(i.at)}{i.by && ` · ${i.by}`}</span>;
    return i.state === "ready"
      ? <button type="button" aria-label={`โอนคืนแล้ว ${i.no}`} className={REFUND_PRIMARY} onClick={() => onTransfer(target)}>โอนคืนแล้ว</button>
      : (
        <div className="flex justify-end gap-2">
          {i.link && <CopyButton text={messageOf(i)} says={MESSAGE} label={`คัดลอกข้อความและลิงก์ ${i.no}`} onCopied={onCopied}>ข้อความ + ลิงก์</CopyButton>}
          <button type="button" aria-label={`กรอกบัญชีแทน ${i.no}`} className={`${REFUND_LIGHT} ${LIGHT}`} onClick={() => onAccount(target)}>กรอกแทน</button>
        </div>
      );
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 p-4 sm:px-6">
        <div role="tablist" aria-label="คืนเงิน" className="inline-flex rounded-xl bg-gray-100 p-1 dark:bg-white/5">
          {([["wait", "รอคืนเงิน"], ["done", "โอนคืนแล้ว"]] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" id={`refund-sub-${key}`} aria-selected={sub === key} aria-controls="refund-sub-panel" onClick={() => setSub(key)}
              className={`h-10 rounded-lg px-4 text-sm ${sub === key ? "bg-white font-medium text-gray-800 shadow-theme-xs dark:bg-gray-800 dark:text-white/90" : "text-gray-600 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
              {label}{items ? ` ${of(key).length}` : ""}
            </button>
          ))}
        </div>
        {items && <span data-refund-total className={SUB}>รวม <b className="text-gray-800 dark:text-white/90">{baht(total)}</b></span>}
      </div>

      <div role="tabpanel" id="refund-sub-panel" aria-labelledby={`refund-sub-${sub}`}>
      {loadError ? (
        <div className="px-4 py-12 text-center sm:px-6">
          <p className="mb-4 text-sm text-error-600">โหลดรายการคืนเงินไม่สำเร็จ</p>
          <Button size="sm" onClick={onRetry}>ลองใหม่</Button>
        </div>
      ) : !items ? (
        <p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>
      ) : rows.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-gray-400 sm:px-6">{searching ? "ไม่พบรายการที่ตรงกับเงื่อนไข" : sub === "done" ? "ยังไม่มีรายการที่โอนคืนแล้ว" : "ไม่มีรายการรอคืนเงิน"}</p>
      ) : isLg ? (
        <div aria-busy={isLoading} className={`relative w-0 min-w-full overflow-x-auto ${isLoading ? "opacity-60" : ""}`}>
          <Table>
            <TableHeader className="border-y border-gray-100 dark:border-white/[0.05]">
              <TableRow>
                {["Order no.", "Customer", "สาเหตุ"].map(h => <TableCell isHeader key={h} className={TH}>{h}</TableCell>)}
                <TableCell isHeader className={TH_END}>ยอดคืน</TableCell>
                <TableCell isHeader className={TH}>บัญชีรับเงินคืน</TableCell>
                <TableCell isHeader className={TH_END}><span className="sr-only">จัดการ</span></TableCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(i => (
                <TableRow key={`${i.order_id}/${i.key}`} onClick={() => onView(i.order_id)} className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-white/[0.05] dark:text-gray-300 dark:hover:bg-white/[0.02]">
                  <TableCell className={TD}>{orderNo(i)}<span className={`block ${SUB}`}>{typeLabel(i.rts, i.round)}</span></TableCell>
                  <TableCell className={TD}><span className="font-semibold text-gray-800 dark:text-white/90">{i.username || "—"}</span><span className={`block ${SUB}`}>{i.name}</span></TableCell>
                  <TableCell className="min-w-40 px-3 py-3 text-theme-sm text-gray-800 dark:text-white/90">{i.cause}</TableCell>
                  <TableCell className={`${TD} text-end font-semibold text-gray-800 dark:text-white/90`}>{baht(i.amount)}</TableCell>
                  <TableCell className="px-3 py-3 text-theme-sm" onClick={e => e.stopPropagation()}>{account(i)}</TableCell>
                  <TableCell className={`${TD} text-end`} onClick={e => e.stopPropagation()}>{action(i)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <ul aria-busy={isLoading} className={`divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/[0.05] dark:border-white/[0.05] ${isLoading ? "opacity-60" : ""}`}>
          {rows.map(i => (
            <li key={`${i.order_id}/${i.key}`} data-refund-card={i.order_id} onClick={() => onView(i.order_id)} className="cursor-pointer space-y-2 px-4 py-3 text-theme-sm hover:bg-gray-50 dark:hover:bg-white/[0.02] sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {orderNo(i)} <span className={SUB}>{typeLabel(i.rts, i.round)}</span>
                  <p className="break-words text-gray-800 dark:text-white/90"><b>{i.username || "—"}</b> <span className={SUB}>{i.name}</span></p>
                </div>
                <b className="shrink-0 text-base text-gray-800 dark:text-white/90">{baht(i.amount)}</b>
              </div>
              <p className="text-gray-800 dark:text-white/90">{i.cause}</p>
              <div onClick={e => e.stopPropagation()} className="space-y-2">
                {account(i)}
                <div className="flex justify-end">{action(i)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
}
