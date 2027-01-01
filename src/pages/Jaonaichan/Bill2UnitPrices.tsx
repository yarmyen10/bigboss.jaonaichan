import { type ReactNode, useEffect, useState } from "react";
import PageHeader from "../../components/common/PageHeader";
import PageMeta from "../../components/common/PageMeta";
import PageSpinner from "../../components/common/PageSpinner";
import Input from "../../components/form/input/InputField";
import Label from "../../components/form/Label";
import Bill2Preview, { Thumb } from "../../components/jaonaichan/Bill2Preview";
import Bill2Rewards from "../../components/jaonaichan/Bill2Rewards";
import Bill2SplitDialog, { ReasonSelect } from "../../components/jaonaichan/Bill2SplitDialog";
import Badge from "../../components/ui/badge/Badge";
import Button from "../../components/ui/button/Button";
import { Modal } from "../../components/ui/modal";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../../components/ui/modal/ModalSections";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../../components/ui/table";
import Toast from "../../components/ui/toast/Toast";
import { cellId, FIELDS, REQUIRED, useBill2Round } from "../../hooks/jaonaichan/useBill2Round";
import { useMinWidth } from "../../hooks/useMinWidth";
import { ArrowPathIcon, ChevronDownIcon, PencilIcon, SearchOneIcon } from "../../icons";
import type { Bill2Field, Bill2Order, Bill2Part, Bill2Reason, Bill2Refusal, Bill2Result, Bill2Row, Bill2Split } from "../../interfaces/bill2.jaonaichan";
import { baht } from "../../utils/baht";

// Trello "Bill 2 Redesign": the Thai bill of a pre-order round. Entered per ONE piece; every ordered piece is shipped, held or refunded; the server multiplies, adds up and issues the bills (theme src/api/bill2_api.php).

const LABEL: Record<Bill2Field, string> = { china: "ค่าส่งจีน", import: "ค่านำเข้า", extraItems: "Extra Items", extraShipping: "Extra Shipping" };
const isRequired = (f: Bill2Field) => REQUIRED.includes(f);
const defaultOf = (row: Bill2Row, f: Bill2Field) => (f === "china" || f === "import" ? row.defaults[f] : 0);
const rowName = (row: Bill2Row) => `${row.sku || row.name} ราคา ${baht(row.price)}`;
const inputId = (row: Bill2Row, f: Bill2Field) => `b2-${cellId(row.key, f)}`;
const sum = (orders: Bill2Order[]) => orders.reduce((n, o) => n + o.amount, 0);
const people = (orders: Bill2Order[]) => new Set(orders.map(o => o.memberNo || o.no)).size;
const PART: Record<Bill2Part, string> = { ship: "ส่งรอบนี้", hold: "🟠 ค้างจัดส่ง", refund: "🔴 คืนเงิน" };
const PARTS = Object.keys(PART) as Bill2Part[];
const CARRY_PART: Record<Bill2Part, string> = { ship: "🟢 มาแล้ว ส่งรอบนี้", hold: "🟠 ยังค้างอยู่", refund: "🔴 คืนเงิน" };   // pieces an earlier round held back
const SELECT = "h-11 w-full rounded-lg border px-2 text-sm text-gray-800 disabled:opacity-50 dark:text-white/90";
const SELECT_TINT: Record<Bill2Part | "mixed", string> = {
  ship: "border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900", mixed: "border-brand-300 bg-brand-50 dark:border-brand-800 dark:bg-gray-900",
  hold: "border-warning-400 bg-warning-50 dark:bg-gray-900", refund: "border-error-300 bg-error-50 dark:bg-gray-900",
};
const NOT_WHOLE = "จำนวนเต็ม 0 – 999,999";

const TH = "whitespace-nowrap px-2 py-3 text-theme-xs font-medium text-gray-500 first:pl-4 last:pr-4 dark:text-gray-400";
const TD = "px-2 py-3 align-top text-theme-sm text-gray-700 dark:text-gray-300";
const BORDER = "border-b border-gray-100 dark:border-white/[0.05]";

function Dialog({ title, children, footer, onClose }: { title: string; children: ReactNode; footer: ReactNode; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} className="m-4 max-w-lg">
      <div role="dialog" aria-modal="true" aria-labelledby="b2-dialog-title">
        <ModalPanel>
          <ModalHeader><h2 id="b2-dialog-title" className="break-words text-lg font-semibold text-gray-800 dark:text-white/90">{title}</h2></ModalHeader>
          <ModalBody className="space-y-4 text-sm text-gray-700 dark:text-gray-300">{children}</ModalBody>
          <ModalFooter>{footer}</ModalFooter>
        </ModalPanel>
      </div>
    </Modal>
  );
}

const Fact = ({ label, value, danger }: { label: string; value: string; danger?: boolean }) => (
  <li className={`${BORDER} flex justify-between gap-3 py-2`}><span>{label}</span><b className={`shrink-0 tabular-nums ${danger ? "text-error-600" : ""}`}>{value}</b></li>
);

type Ask = { kind: "publish" } | { kind: "missing" } | { kind: "recall"; order?: Bill2Order } | { kind: "reset" } | { kind: "round"; to: string };

export default function Bill2UnitPrices() {
  const [round, setRound] = useState("");   // "" = the newest round, the server picks it
  const [tab, setTab] = useState<"now" | "carry" | "rewards">("now");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<{ kind: "custom" | "missing" | "short"; keys: string[] } | null>(null);   // the rows of that moment: one must not vanish while it is being filled in
  const [ask, setAsk] = useState<Ask | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [splitting, setSplitting] = useState<Bill2Row | null>(null);
  const [checking, setChecking] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState<{ message: string; changed?: string } | null>(null);
  const [focus, setFocus] = useState("");
  const wide = useMinWidth(1024);
  const b = useBill2Round(round);
  const { data, shown, dirty, missing, invalid, text } = b;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(focus);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
    setFocus("");
  }, [focus]);

  const ready = !b.isLoading && !b.loadError && shown !== null;
  const nowRows = ready ? shown.rows : [], carryRows = ready ? shown.carryRows : [];
  const allRows = [...nowRows, ...carryRows];
  const carry = tab === "carry", rows = tab === "rewards" ? [] : carry ? carryRows : nowRows;
  const orders = ready ? shown.orders.filter(o => o.state !== "waiting") : [];   // held pieces that have not arrived have no bill
  const isCustom = (row: Bill2Row) => FIELDS.some(f => text(row, f) !== String(defaultOf(row, f)));
  const custom = rows.filter(isCustom).map(r => r.key);
  const byHand = rows.filter(r => b.linesOf(r).some(l => l.byHand));
  const missingKeys = [...new Set(missing.map(m => m.row.key))], missingHere = missingKeys.filter(key => rows.some(r => r.key === key));
  const count = (row: Bill2Row, part: Bill2Part) => b.linesOf(row).reduce((n, l) => n + l[part], 0);
  const statusOf = (row: Bill2Row) => PARTS.find(part => count(row, part) === row.qty) ?? "mixed";
  const short = rows.filter(r => count(r, "ship") < r.qty).map(r => r.key);
  const s = search.trim().toLowerCase();
  const visible = rows.filter(r => (!filter || filter.keys.includes(r.key)) && (!s || `${r.sku} ${r.name} ${r.options.join(" ")}`.toLowerCase().includes(s)));

  const inState = (...states: Bill2Order["state"][]) => orders.filter(o => states.includes(o.state));
  const fresh = inState("new").filter(o => !o.block), changed = inState("edited").filter(o => !o.block);
  const due = [...fresh, ...changed];
  const blocked = inState("new", "edited").filter(o => o.block);
  const issued = inState("published", "edited"), done = inState("paid", "verify", "packed");
  const doneLabel = inState("packed").length ? "จ่ายแล้ว / ส่งสลิป / แพ็คแล้ว" : "จ่ายแล้ว / ส่งสลิปแล้ว";
  const recallable = orders.filter(o => o.canRecall);
  const billed = orders.filter(o => o.state !== "new" || !o.block);
  const pays = (list: Bill2Order[]) => list.filter(o => o.amount > 0), owed = (list: Bill2Order[]) => list.filter(o => o.amount < 0);
  // what the shop still owes: bills below 0 and pieces refunded after the bill was paid, less what it has transferred
  const owing = billed.map(o => ({ ...o, amount: Math.round(((o.afterAmount ?? 0) - Math.min(0, o.amount) - (o.returned ?? 0)) * 100) / 100 })).filter(o => o.amount > 0), toReturn = sum(owing);
  const belowZero = owed(due).filter(o => o.discount);
  const over = nowRows.filter(r => r.po.some(p => p.over > 0));
  const roundName = data?.rounds.find(r => r.id === data.round)?.name ?? "";

  const goTo = (row: Bill2Row, field: Bill2Field) => { setTab(carryRows.includes(row) ? "carry" : "now"); setSearch(""); setFocus(inputId(row, field)); };
  /** Whole numbers everywhere, or the first one that is not gets the focus. */
  const valid = () => {
    if (!invalid) return true;
    setFilter(null);
    const row = allRows.find(r => FIELDS.some(f => !b.isWhole(text(r, f))));
    if (b.localBad || !row) setFocus("b2-local"); else goTo(row, FIELDS.find(f => !b.isWhole(text(row, f)))!);
    return false;
  };
  /** The bills of this very moment before they are shown or issued: somebody may have paid or edited since the page was loaded. */
  const check = async () => {
    if (!valid()) return false;
    setChecking(true);
    const state = await b.calculate();
    setChecking(false);
    if (!state) setError({ message: "คำนวณยอดไม่สำเร็จ กรุณาลองใหม่" });
    return state !== null;
  };
  const refused = (res: Bill2Result | Bill2Refusal): res is Bill2Refusal => {
    if ("rows" in res) return false;
    setError({ message: res.message, changed: { changed: "มีคนบันทึกก่อนหน้าคุณ", quantity_changed: "จำนวนในออเดอร์เปลี่ยนไปแล้ว" }[res.code] });
    return true;
  };
  /** what was left out for a reason the page does not show already (a blocked order is listed on it) */
  const report = (res: Bill2Result, verb: string) => {
    const left = (res.skipped ?? []).filter(x => !res.orders.find(o => o.id === x.id && o.extra === x.extra)?.block);
    if (left.length) setError({ message: `${verb}แล้ว ${res.done} ออเดอร์ ไม่สำเร็จ ${left.length} ออเดอร์: ${left.slice(0, 5).map(x => `${x.no} (${x.reason})`).join(", ")}${left.length > 5 ? " …" : ""}` });
    else setToast(`${verb}แล้ว ${res.done} ออเดอร์`);
  };

  const saveDraft = async () => {
    if (valid() && !refused(await b.write("draft"))) setToast("บันทึกร่างแล้ว ลูกค้ายังไม่เห็น");
  };
  const askPublish = async () => {
    if (!valid()) return;
    if (missing.length) setAsk({ kind: "missing" });
    else if (await check()) setAsk({ kind: "publish" });
  };
  const publish = async () => {
    setAsk(null);
    const res = await b.write("publish");
    if (!refused(res)) report(res, "เผยแพร่");
  };
  const recall = async (order?: Bill2Order) => {
    setAsk(null);
    const res = await b.write("recall", order);
    if (!refused(res)) report(res, "ดึงกลับ");
  };
  const refund: Parameters<typeof Bill2SplitDialog>[0]["onRefund"] = async (changes, done) => {
    const wrong = await b.refund(changes);
    if (wrong) setError({ message: `บันทึกไม่สำเร็จบางรายการ กรุณาตรวจอีกครั้ง · ${wrong}` }); else setToast(`บันทึกแล้ว: ${done}`);
  };
  const changeRound = (to: string) => { setAsk(null); setRound(to); setSearch(""); setFilter(null); };

  const field = (row: Bill2Row, f: Bill2Field) => {
    const value = text(row, f), def = defaultOf(row, f), empty = isRequired(f) && value === "", bad = !b.isWhole(value);
    return (
      <div className="relative">
        <Input id={inputId(row, f)} aria-label={`${LABEL[f]} ${rowName(row)}`} inputMode="numeric" value={value} placeholder={isRequired(f) ? "ระบุ" : "0"} error={empty || bad} hint={bad ? NOT_WHOLE : undefined}
          className={`text-end lg:pl-2 ${value === String(def) ? "" : "pr-10"}`} onFocus={e => e.target.select()} onChange={e => b.setCells([[row, f, e.target.value]])} />
        {value !== String(def) && (
          <button type="button" aria-label={`คืนค่าเริ่มต้น ${LABEL[f]} ${rowName(row)}`} title={`กลับเป็นค่าเริ่มต้น ${def}`} onClick={() => b.setCells([[row, f, String(def)]])}
            className="absolute right-0 top-0 flex h-11 w-10 items-center justify-center text-gray-500 hover:text-brand-500 dark:text-gray-400">
            <ArrowPathIcon className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  };
  const product = (row: Bill2Row) => (
    <>
      <p className="font-mono text-theme-xs text-gray-500 dark:text-gray-400">{row.sku || "—"}{row.from && ` · รอบ ${row.from.join(", ")}`}</p>
      <p className="break-words font-semibold text-gray-800 dark:text-white/90">{row.name}</p>
      {row.options.length > 0 && <p className="break-words text-theme-xs text-gray-500 dark:text-gray-400">{row.options.join(", ")}</p>}
      {row.po.map(p => <p key={p.option}><Badge size="sm" color="error">Purchase Order: {p.option && `${p.option} `}{p.got ? `สั่งได้ ${p.got} ขาด ${p.short}` : "หมด ไม่ได้สั่ง"}</Badge></p>)}
    </>
  );
  /** Every line of the row that can still change; from then on it stays as set, whatever the Purchase Order says, until it is put back. */
  const setAll = (row: Bill2Row, part: Bill2Part, reason: Bill2Reason = "out") => b.split(b.linesOf(row).filter(l => !l.locked)
    .map((l): [number, Bill2Split] => [l.itemId, { ship: 0, hold: 0, refund: 0, [part]: l.qty, reason: part === "refund" ? reason : "" }]));
  const status = (row: Bill2Row) => {
    const now = statusOf(row), lines = b.linesOf(row), locked = lines.every(l => l.locked);
    const reasons = new Set(lines.filter(l => !l.locked).map(l => l.reason));
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:block">
        <select aria-label={`สถานะ ${rowName(row)}`} value={now} disabled={locked} onChange={e => setAll(row, e.target.value as Bill2Part)} className={`${SELECT} ${SELECT_TINT[now]} min-w-0 flex-1`}>
          {now === "mixed" && <option value="mixed" disabled>แยกรายคน</option>}
          {PARTS.map(part => <option key={part} value={part}>{(row.from ? CARRY_PART : PART)[part]}</option>)}
        </select>
        <div className="flex items-center justify-between gap-1">
          <button type="button" onClick={() => setSplitting(row)} className="min-h-10 text-start text-theme-xs text-brand-500 hover:text-brand-600 dark:text-brand-400">
            {now === "mixed" ? <>{PARTS.filter(part => count(row, part)).map(part => `${{ ship: "ส่ง", hold: "ค้าง", refund: "คืนเงิน" }[part]} ${count(row, part)}`).join(" · ")} <PencilIcon className="inline size-4" aria-hidden="true" /></> : `แยกรายคน (${people(lines.map(l => l.order))})`}
          </button>
          {byHand.includes(row) && (
            <button type="button" aria-label={`คืนค่าเริ่มต้น สถานะ ${rowName(row)}`} title={row.from ? "กลับเป็นยังค้างอยู่" : "ให้เป็นตาม Purchase Order"} onClick={() => b.unsplit([row])}
              className="flex size-10 shrink-0 items-center justify-center text-gray-500 hover:text-brand-500 dark:text-gray-400">
              <ArrowPathIcon className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {now === "refund" && !locked && <ReasonSelect label={`เหตุผลคืนเงิน ${rowName(row)}`} value={reasons.size === 1 ? [...reasons][0] : ""} className="w-full" onChange={reason => setAll(row, "refund", reason)} />}
      </div>
    );
  };
  const tint = (row: Bill2Row) => ({ ship: "", mixed: "", hold: "bg-warning-50/50 dark:bg-warning-500/5", refund: "bg-error-50/50 dark:bg-error-500/5" })[statusOf(row)];
  const chip = (kind: "custom" | "missing" | "short" | null, label: string, keys: string[]) => (
    <button key={label} type="button" aria-pressed={(filter?.kind ?? null) === kind} onClick={() => setFilter(kind && { kind, keys })}
      className={`h-10 whitespace-nowrap rounded-lg px-3 text-sm ${(filter?.kind ?? null) === kind ? "bg-brand-50 font-medium text-brand-500 dark:bg-brand-500/15 dark:text-brand-400" : kind === "missing" ? "text-error-600 hover:bg-error-50" : "text-gray-500 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-white/[0.03]"}`}>
      {label} {keys.length}
    </button>
  );

  const progress = invalid ? "มีช่องที่ไม่ใช่จำนวนเต็ม"
    : missing.length ? `ยังไม่ระบุ ${missing.length} ช่อง`
    : b.calcFailed ? "คำนวณยอดไม่สำเร็จ"
    : b.calculating ? "กำลังคำนวณยอด…"
    : dirty ? "ยังไม่ได้บันทึก"
    : !due.length ? "เผยแพร่ครบแล้ว"
    : data?.savedAt ? `บันทึกล่าสุด ${new Date(data.savedAt).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })} รอเผยแพร่ ${due.length} ออเดอร์`
    : "ค่าเริ่มต้นจากระบบ ยังไม่ได้บันทึก";

  return (
    <>
      <PageMeta title="Bill 2 Unit Prices | Jaonaichan Admin" description="The Thai bill of a pre-order round, entered per piece" />
      <PageHeader title="Bill 2 Unit Prices" description="กรอกค่าของสินค้า 1 ชิ้น ลูกค้าสั่งกี่ชิ้นระบบคูณให้ในบิล เช่น ค่าส่งจีน 20 สั่ง 2 ชิ้น = 40" />

      <div className="space-y-6">
        <section aria-label="รอบ" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <Label htmlFor="b2-round">รอบพรีออเดอร์</Label>
              <div className="relative">
                <select id="b2-round" value={round || String(data?.round ?? "")} disabled={!data || b.isSaving} onChange={e => (dirty ? setAsk({ kind: "round", to: e.target.value }) : changeRound(e.target.value))}
                  className="h-11 w-full appearance-none truncate rounded-lg border border-gray-300 bg-white px-4 py-2 pr-10 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
                  {data?.round == null && <option value="" disabled>รอบพรีออเดอร์</option>}
                  {data?.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-gray-700 dark:text-gray-400" aria-hidden="true" />
              </div>
            </div>
            <div>
              <Label htmlFor="b2-local">ค่าจัดส่งในไทย (฿ ต่อออเดอร์)</Label>
              <Input id="b2-local" inputMode="numeric" placeholder="30" value={ready ? b.local : ""} disabled={!ready} error={b.localBad} hint={b.localBad ? NOT_WHOLE : undefined} onChange={e => b.setLocal(e.target.value)} />
            </div>
          </div>
          {ready && (
            <div className="flex flex-wrap items-center gap-2 text-theme-sm text-gray-500 dark:text-gray-400">
              <Badge size="sm" color="light">{inState("new").length} ออเดอร์ ลูกค้ายังไม่เห็น</Badge>
              {inState("edited").length > 0 && <Badge size="sm" color="warning">{inState("edited").length} แก้ไข รอเผยแพร่</Badge>}
              {inState("published").length > 0 && <Badge size="sm" color="success">{inState("published").length} เผยแพร่แล้ว</Badge>}
              {done.length > 0 && <Badge size="sm" color="primary">{done.length} {doneLabel}</Badge>}
              {shown.unpaidBill1 > 0 && <span>+ {shown.unpaidBill1} ออเดอร์ยังไม่จ่ายบิลจีน (ยังไม่นับ)</span>}
              {recallable.length > 0 && <button type="button" className="h-10 text-brand-500 hover:text-brand-600 sm:ml-auto" onClick={() => setAsk({ kind: "recall" })}>ดึงกลับเป็นร่าง</button>}
            </div>
          )}
          {blocked.length > 0 && (
            <details className="group text-theme-sm text-gray-700 dark:text-gray-300">
              <summary className="flex min-h-10 cursor-pointer items-center gap-2 font-medium text-warning-600 dark:text-orange-400">
                <ChevronDownIcon className="size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />{blocked.length} ออเดอร์ออกบิลจากหน้านี้ไม่ได้
              </summary>
              <ul>
                {blocked.map(o => <li key={`${o.id}/${o.extra}`} className={`${BORDER} flex flex-wrap gap-x-3 gap-y-1 py-2`}><span className="font-medium">{o.no}</span><span className="min-w-0 break-words">{o.name}</span><span className="text-gray-500 dark:text-gray-400">{o.block}</span></li>)}
              </ul>
            </details>
          )}
        </section>

        <section aria-label="ราคาต่อชิ้น" className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          {b.loadError ? (
            <div className="px-4 py-12 text-center sm:px-6">
              <p className="mb-4 text-sm text-error-600">โหลดข้อมูลไม่สำเร็จ</p>
              <Button variant="outline" size="sm" onClick={() => void b.reload()}>ลองใหม่</Button>
            </div>
          ) : !ready ? (
            <p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>
          ) : (
            <>
            <div role="tablist" aria-label="สินค้า" className={`${BORDER} flex gap-4 overflow-x-auto px-4 sm:gap-6 sm:px-6`}>
              {([["now", "สินค้ารอบนี้", nowRows.length], ["carry", "ค้างจากรอบก่อน", carryRows.reduce((n, r) => n + count(r, "hold"), 0)], ["rewards", "ของรางวัล / ส่วนลด", orders.reduce((n, o) => n + b.rewardsOf(o).length, 0)]] as const).map(([key, label, n]) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setSearch(""); setFilter(null); }}
                  className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 text-sm font-medium ${tab === key ? "border-brand-500 text-brand-500" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
                  {label}{n > 0 && <Badge size="sm" color={key === "carry" ? "warning" : tab === key ? "primary" : "light"}>{n.toLocaleString()}</Badge>}
                </button>
              ))}
            </div>
            {tab === "rewards" ? <Bill2Rewards orders={orders} rewardsOf={b.rewardsOf} onChange={b.reward} /> : !rows.length ? (carry ? (
            <p className="px-4 py-12 text-center text-sm text-gray-500 dark:text-gray-400 sm:px-6">ไม่มีของค้างจากรอบก่อน</p>
          ) : (
            <div className="px-4 py-12 text-center sm:px-6">
              <p className="font-semibold text-gray-800 dark:text-white/90">ยังไม่มีออเดอร์ที่จ่ายบิลจีนในรอบนี้</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">สินค้าจะขึ้นเองเมื่อลูกค้าจ่ายบิลจีนแล้ว</p>
            </div>
          )) : (
            <>
              <div className={`${BORDER} flex flex-col gap-3 p-4 sm:px-6 lg:flex-row lg:items-center`}>
                <div className="relative lg:w-72">
                  <span className="absolute left-4 top-1/2 z-1 -translate-y-1/2 text-gray-500 dark:text-gray-400"><SearchOneIcon /></span>
                  <Input aria-label="ค้นหาสินค้า" placeholder="ค้นหารหัส / ชื่อสินค้า" value={search} className="pl-11" onChange={e => setSearch(e.target.value)} />
                </div>
                <div role="group" aria-label="ตัวกรอง" className="flex flex-wrap gap-1">
                  {chip(null, "ทั้งหมด", rows.map(r => r.key))}
                  {chip("custom", "แก้ค่าเอง", custom)}
                  {!carry && chip("short", "ค้าง / หมด", short)}
                  {(missingHere.length > 0 || filter?.kind === "missing") && chip("missing", "ยังไม่ครบ", missingHere)}
                </div>
                <Button variant="outline" size="sm" className="lg:ml-auto" startIcon={<ArrowPathIcon className="size-4" aria-hidden="true" />} disabled={!custom.length && !byHand.length} onClick={() => setAsk({ kind: "reset" })}>คืนค่าเริ่มต้นทั้งหมด</Button>
              </div>
              {!visible.length ? (
                <div className="px-4 py-12 text-center sm:px-6">
                  <p className="font-semibold text-gray-800 dark:text-white/90">ไม่พบสินค้าที่ค้นหา</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">ลองเปลี่ยนคำค้นหา หรือเลือก “ทั้งหมด”</p>
                </div>
              ) : wide ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className={BORDER}>
                      <TableRow>
                        <TableCell colSpan={5}>{null}</TableCell>
                        <TableCell isHeader colSpan={4} className="rounded-t-lg bg-brand-50 py-1 text-center text-theme-xs font-medium text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">กรอกต่อ 1 ชิ้น (฿)</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell isHeader className={`${TH} text-start`}>รูป</TableCell>
                        <TableCell isHeader className={`${TH} text-start`}>สินค้า</TableCell>
                        <TableCell isHeader className={`${TH} text-end`}>ราคา</TableCell>
                        <TableCell isHeader className={`${TH} text-end`}>{carry ? "ค้าง" : "ลูกค้าสั่ง"}</TableCell>
                        <TableCell isHeader className={`${TH} text-start`}>สถานะ</TableCell>
                        {FIELDS.map(f => <TableCell key={f} isHeader className={`${TH} text-end`}>{LABEL[f]}</TableCell>)}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.map(row => (
                        <TableRow key={row.key} className={`${BORDER} ${tint(row)}`}>
                          <TableCell className={`${TD} pl-4`}><Thumb src={row.image} /></TableCell>
                          <TableCell className={`${TD} w-full`}>{product(row)}</TableCell>
                          <TableCell className={`${TD} whitespace-nowrap text-end tabular-nums`}>{baht(row.price)}</TableCell>
                          <TableCell className={`${TD} whitespace-nowrap text-end tabular-nums`}>{row.qty.toLocaleString()} ชิ้น</TableCell>
                          <TableCell className={TD}><div className="w-36">{status(row)}</div></TableCell>
                          {FIELDS.map(f => <TableCell key={f} className={`${TD} last:pr-4`}><div className="ml-auto w-24">{b.ships(row) ? field(row, f) : <p className="py-3 pr-4 text-end text-gray-400">{statusOf(row) === "hold" ? 0 : "–"}</p>}</div></TableCell>)}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <ul>
                  {visible.map(row => (
                    <li key={row.key} className={`${BORDER} ${tint(row)} space-y-3 p-4 sm:px-6`}>
                      <div className="flex items-center gap-3">
                        <Thumb src={row.image} />
                        <div className="min-w-0 flex-1">{product(row)}</div>
                        <p className="shrink-0 text-end text-theme-sm tabular-nums text-gray-700 dark:text-gray-300">{baht(row.price)}<br />{carry && "ค้าง "}{row.qty.toLocaleString()} ชิ้น</p>
                      </div>
                      {status(row)}
                      {b.ships(row) && (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {FIELDS.map(f => <div key={f} className="min-w-0"><Label htmlFor={inputId(row, f)}>{LABEL[f]}</Label>{field(row, f)}</div>)}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
            </>
          )}
        </section>

        {allRows.length > 0 && (
          <section aria-label="สรุปและเผยแพร่" className="sticky bottom-0 z-10 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-lg dark:border-gray-800 dark:bg-gray-900 sm:flex-row sm:items-center sm:px-6">
            <div className="min-w-0 sm:flex-1">
              <p className="text-theme-sm text-gray-500 dark:text-gray-400"><b className="text-lg tabular-nums text-gray-800 dark:text-white/90">{baht(sum(pays(billed)))}</b> เก็บจากบิล 2 รวม {billed.length} ออเดอร์{toReturn > 0 && <> · <span className="text-error-600">ต้องคืนเงิน {baht(toReturn)} ({people(owing)} คน)</span></>}</p>
              <p aria-live="polite" className={`text-theme-xs ${invalid || missing.length || b.calcFailed ? "text-error-600" : dirty ? "text-warning-600 dark:text-orange-400" : "text-gray-500 dark:text-gray-400"}`}>{progress}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:flex">
              <Button variant="outline" size="sm" className="whitespace-nowrap" disabled={checking || !billed.length && !blocked.length} onClick={() => void check().then(ok => { if (ok) setPreviewing(true); })}>ดูตัวอย่างบิล</Button>
              <Button variant="outline" size="sm" className="whitespace-nowrap" disabled={!dirty} onClick={() => void saveDraft()}>บันทึกร่าง</Button>
              <Button size="sm" className="col-span-2 whitespace-nowrap" disabled={checking || (!due.length && !missing.length)} onClick={() => void askPublish()}>
                {!issued.length && !done.length ? "เผยแพร่" : due.length ? `เผยแพร่ที่เหลือ (${due.length})` : "เผยแพร่แล้ว"}
              </Button>
            </div>
          </section>
        )}
      </div>

      {previewing && orders.length > 0 && <Bill2Preview title={roundName} orders={orders} incomplete={missing.length > 0} onRecall={order => setAsk({ kind: "recall", order })} onClose={() => { if (!ask) setPreviewing(false); }} />}

      {splitting && <Bill2SplitDialog row={splitting} lines={b.linesOf(splitting)} onSave={b.split} onRefund={refund} onClose={() => setSplitting(null)} />}

      {ask?.kind === "missing" && (
        <Dialog title="ยังเผยแพร่ไม่ได้ ระบุไม่ครบ" onClose={() => setAsk(null)} footer={
          <>
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => setAsk(null)}>ยกเลิก</Button>
            <Button size="sm" className="flex-1 sm:flex-none" onClick={() => { setAsk(null); setFilter({ kind: "missing", keys: missingKeys }); goTo(missing[0].row, missing[0].field); }}>ไปกรอกให้ครบ</Button>
          </>
        }>
          <p>ต้องระบุค่าส่งจีนและค่านำเข้าให้ครบทุกสินค้า ถ้าไม่มีให้ใส่ 0</p>
          <ul>
            {allRows.filter(r => missingKeys.includes(r.key)).map(r => (
              <li key={r.key} className={`${BORDER} flex justify-between gap-3 py-2`}><span className="min-w-0 break-words">{r.sku || "—"} · {r.name} · {baht(r.price)}</span><b className="shrink-0 text-error-600">{missing.filter(m => m.row.key === r.key).map(m => LABEL[m.field]).join(", ")}</b></li>
            ))}
          </ul>
        </Dialog>
      )}
      {ask?.kind === "publish" && (
        <Dialog title={`เผยแพร่บิล 2 · ${roundName}?`} onClose={() => setAsk(null)} footer={
          <>
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => setAsk(null)}>ยกเลิก</Button>
            <Button size="sm" className="flex-1 sm:flex-none" disabled={!due.length} onClick={() => void publish()}>เผยแพร่</Button>
          </>
        }>
          <p>หลังกดเผยแพร่ ลูกค้าจะเห็นบิลไทยและทำรายการได้ทันที</p>
          <ul>
            {fresh.length > 0 && <Fact label="ออกบิลใหม่" value={`${fresh.length} ออเดอร์`} />}
            {changed.length > 0 && <Fact label="เปลี่ยนยอดบิลที่ยังไม่จ่าย" value={`${changed.length} ออเดอร์`} />}
            {done.length > 0 && <Fact label={`${doneLabel} ยอดไม่เปลี่ยน`} value={`${done.length} ออเดอร์`} />}
            {blocked.length > 0 && <Fact label="ออกบิลไม่ได้ ข้ามไป" value={`${blocked.length} ออเดอร์`} />}
            <Fact label="ต้องชำระเพิ่ม" value={`${pays(due).length} ออเดอร์ · ${baht(sum(pays(due)))}`} />
            {owed(due).length > 0 && <Fact danger label="ร้านต้องคืนเงิน" value={`${owed(due).length} ออเดอร์ · ${baht(-sum(owed(due)))}`} />}
            {due.some(o => o.amount === 0) && <Fact label="ยอด 0 ไม่ต้องชำระ" value={`${due.filter(o => o.amount === 0).length} ออเดอร์`} />}
          </ul>
          {over.length > 0 && (
            <div className="rounded-lg bg-warning-50 p-3 text-warning-700 dark:bg-warning-500/10 dark:text-orange-400">
              <p className="font-semibold">{over.length} สินค้าตั้งส่งหรือค้างไว้เกินจำนวนที่ Purchase Order สั่งได้</p>
              {over.map(r => <p key={r.key} className="break-words">{r.sku || r.name} · {baht(r.price)} (เกิน {r.po.reduce((n, p) => n + p.over, 0)} ชิ้น)</p>)}
            </div>
          )}
          {belowZero.length > 0 && (
            <div className="rounded-lg bg-error-50 p-3 text-error-700 dark:bg-error-500/10 dark:text-error-400">
              <p className="font-semibold">ส่วนลดมากกว่ายอดบิล {belowZero.length} ออเดอร์ ร้านต้องคืนเงินให้ลูกค้า</p>
              {belowZero.map(o => <p key={o.id} className="break-words">{o.memberNo || "—"} · {o.name} · {o.no} · ส่วนลด {baht(o.discount ?? 0)} ต้องคืน {baht(-o.amount)}</p>)}
            </div>
          )}
        </Dialog>
      )}
      <AlertModal
        isOpen={ask?.kind === "recall"}
        onClose={() => setAsk(null)}
        title={ask?.kind === "recall" && ask.order ? `ดึงบิลของ ${ask.order.no} กลับเป็นร่าง?` : "ดึงบิล 2 กลับเป็นร่าง?"}
        message={`ลูกค้าจะไม่เห็นบิลไทยและชำระไม่ได้ จนกว่าจะเผยแพร่อีกครั้ง${ask?.kind === "recall" && !ask.order ? ` · ดึงกลับ ${recallable.length} ออเดอร์${done.length ? ` · ${doneLabel} ดึงกลับไม่ได้ ${done.length} ออเดอร์` : ""}` : ""}`}
        confirmLabel="ดึงกลับเป็นร่าง"
        cancelLabel="ยกเลิก"
        onConfirm={() => { if (ask?.kind === "recall") void recall(ask.order); }}
      />
      <AlertModal
        isOpen={ask?.kind === "reset"}
        onClose={() => setAsk(null)}
        title="คืนค่าเริ่มต้นทั้งหมด?"
        message={carry ? "ช่องราคาทุกช่องของของค้างจะกลับเป็นค่าส่งจีน 10% และค่านำเข้า 20% ของราคา ส่วน Extra เป็น 0 สถานะที่ตั้งเองจะกลับเป็นยังค้างอยู่"
          : "ช่องราคาทุกช่องของรอบนี้จะกลับเป็นค่าส่งจีน 10% และค่านำเข้า 20% ของราคา ส่วน Extra เป็น 0 สถานะสินค้าที่ตั้งเองจะกลับเป็นตาม Purchase Order ยกเว้นบิลที่เผยแพร่แล้ว ชิ้นที่แจ้งลูกค้าว่าค้างหรือคืนเงินจะยังเป็นเหมือนเดิม"}
        confirmLabel="คืนค่า"
        cancelLabel="ยกเลิก"
        onConfirm={() => { b.setCells(rows.flatMap(r => FIELDS.map((f): [Bill2Row, Bill2Field, string] => [r, f, String(defaultOf(r, f))]))); b.unsplit(rows); setFilter(null); setAsk(null); }}
      />
      <AlertModal
        isOpen={ask?.kind === "round"}
        onClose={() => setAsk(null)}
        title="ยังไม่ได้บันทึก"
        message="เปลี่ยนรอบแล้ว ค่าที่ยังไม่บันทึกของรอบนี้จะหายไป"
        confirmLabel="เปลี่ยนรอบ"
        cancelLabel="ยกเลิก"
        onConfirm={() => { if (ask?.kind === "round") changeRound(ask.to); }}
      />
      <AlertModal
        isOpen={error !== null}
        onClose={() => setError(null)}
        variant="error"
        title={error?.changed}
        message={error?.message ?? ""}
        confirmLabel={error?.changed ? "โหลดค่าล่าสุด" : undefined}
        cancelLabel="ปิด"
        onConfirm={error?.changed ? () => { setError(null); setFilter(null); void b.reload(); } : undefined}
      />
      {b.isSaving && <PageSpinner />}
      {toast && <Toast message={toast} onHide={() => setToast("")} />}
    </>
  );
}
