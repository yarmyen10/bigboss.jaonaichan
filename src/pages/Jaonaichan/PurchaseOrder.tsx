import { lazy, type ReactNode, Suspense, useMemo, useState } from "react";
import PageHeader from "../../components/common/PageHeader";
import PageMeta from "../../components/common/PageMeta";
import PageSpinner from "../../components/common/PageSpinner";
import Input from "../../components/form/input/InputField";
import Label from "../../components/form/Label";
import Badge from "../../components/ui/badge/Badge";
import Button from "../../components/ui/button/Button";
import { Modal } from "../../components/ui/modal";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../../components/ui/modal/ModalSections";
import { CatIcon } from "../../components/ui/PetIcons";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../../components/ui/table";
import Toast from "../../components/ui/toast/Toast";
import { fieldText, lineKey, type PoFieldState, usePurchaseOrder } from "../../hooks/jaonaichan/usePurchaseOrder";
import { useMinWidth } from "../../hooks/useMinWidth";
import { ChevronDownIcon, CopyIcon, SearchOneIcon } from "../../icons";
import type { PoEdit, PoLine, PoOrphan, PoScope } from "../../interfaces/purchase-order.jaonaichan";
import PoTabs, { type PoTab } from "../../components/jaonaichan/PoTabs";

const PurchaseOrderExport = lazy(() => import("./PurchaseOrderExport"));   // tab 2 (document + export) is fetched when it is opened

// Trello "Inventory > Purchase Order": what the customers of a round really ordered, and how many the admin orders from each shop (entered per option, confirmed per option / product / shop).
// The PO document + export is phase 3.

const NO_SHOP = "(ไม่ระบุร้าน)";
const isLink = (shop: string) => /^https?:\/\//i.test(shop);

// values of the shop filter; a real shop gets a prefix, so no name can pass for one of the others
const ALL = "", LINKS = "links", NONE = "none", shopValue = (shop: string) => `shop:${shop}`;
const inShop = (shop: string, filter: string) =>
  filter === ALL || (filter === LINKS ? isLink(shop) : filter === NONE ? shop === "" : shopValue(shop) === filter);

const sumQty = (lines: PoLine[]) => lines.reduce((n, l) => n + l.qty, 0);
const sumOrder = (lines: PoLine[]) => lines.reduce((n, l) => n + (l.orderQty ?? 0), 0);

type Tab = "wait" | "done" | "all";
const inTab = (l: PoLine, tab: Tab) => tab === "all" || l.confirmed === (tab === "done");

const inScope = (l: PoLine, s: PoScope) =>
  s.level === "shop" ? l.shop === s.shop : l.productId === s.productId && (s.level === "product" || l.variationId === s.variationId);
const lineName = (l: Pick<PoLine, "sku" | "name" | "option">) => [l.sku || l.name, l.option !== "-" && l.option].filter(Boolean).join(" · ");
const shopName = (shop: string) => (isLink(shop) ? "(ลิงก์)" : shop || NO_SHOP);

const REASON: Record<PoOrphan["reason"], string> = {
  draft: "ฉบับร่าง", private: "ส่วนตัว (ไม่เผยแพร่)", trash: "อยู่ในถังขยะ", hidden: "Inactive (ซ่อนจากหน้าร้าน)",
  variation_off: "ปิดขายตัวเลือกนี้", variation_deleted: "ตัวเลือกถูกลบแล้ว", option_missing: "สั่งไว้ก่อนมีตัวเลือก",
};

function groupBy<K>(lines: PoLine[], key: (l: PoLine) => K): [K, PoLine[]][] {
  const groups = new Map<K, PoLine[]>();
  for (const l of lines) groups.set(key(l), [...(groups.get(key(l)) ?? []), l]);
  return [...groups];
}

// ─── small pieces ────────────────────────────────────────────────────────────

// the shared Select keeps its own value, so it cannot follow Reset or the round the server picked; this one looks the same
function SelectBox({ id, value, disabled, onChange, children }: { id: string; value: string; disabled?: boolean; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
        className="h-11 w-full appearance-none truncate rounded-lg border border-gray-300 bg-white px-4 py-2.5 pr-11 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
      >
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-gray-700 dark:text-gray-400" aria-hidden="true" />
    </div>
  );
}

function SearchBox({ id, label, value, placeholder, onChange }: { id: string; label: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <div className="lg:flex-1">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <span className="absolute left-4 top-1/2 z-1 -translate-y-1/2 text-gray-500 dark:text-gray-400"><SearchOneIcon /></span>
        <Input id={id} value={value} placeholder={placeholder} className="pl-11" onChange={e => onChange(e.target.value)} />
      </div>
    </div>
  );
}

function Stat({ label, value, note, className = "", children }: { label: string; value: number | null; note?: string; className?: string; children?: ReactNode }) {
  return (
    <div className={`rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] ${className}`}>
      <p className="text-theme-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-gray-800 dark:text-white/90">
        {value === null ? "—" : <>{value.toLocaleString()}{note && <span className="text-theme-sm font-normal text-gray-500 dark:text-gray-400"> {note}</span>}</>}
      </p>
      {children}
    </div>
  );
}

function Thumb({ src }: { src: string }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 dark:bg-white/[0.05]">
      {src ? <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" /> : <CatIcon className="text-2xl" />}
    </span>
  );
}

/** a named shop as text; a link shop as the whole link, which opens, + a copy button. `lines` = all of the shop, `visible` = how many of them the filter and the tab leave */
function ShopHead({ shop, lines, visible, onCopy, action }: { shop: string; lines: PoLine[]; visible: number; onCopy: (link: string) => void; action: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
      <div className="min-w-0 lg:flex lg:flex-1 lg:items-center lg:gap-3">
        {isLink(shop) ? (
          <div className="flex min-w-0 items-center gap-2">
            <a href={shop} target="_blank" rel="noopener noreferrer" className="flex min-h-10 min-w-0 items-center break-all text-sm font-medium text-brand-500 underline hover:text-brand-600">{shop}</a>
            <button type="button" aria-label={`คัดลอกลิงก์ ${shop}`} title="คัดลอกลิงก์" onClick={() => onCopy(shop)} className="flex size-10 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/[0.05]">
              <CopyIcon className="size-5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <h3 className="break-words font-semibold text-gray-800 dark:text-white/90">{shop || NO_SHOP}</h3>
        )}
        <p className="shrink-0 text-theme-sm text-gray-500 dark:text-gray-400">
          {new Set(lines.map(l => l.productId)).size} สินค้า · {lines.length} ตัวเลือก{visible < lines.length && ` (แสดง ${visible})`} · QTY {sumQty(lines).toLocaleString()} · Order {sumOrder(lines).toLocaleString()}
        </p>
      </div>
      {action}
    </div>
  );
}

/** One input of a line: saved when it is left (blur / Enter). What is typed lives here until then, afterwards the page knows it (state). */
function SaveInput({ label, value, state, onSave, ...input }: { label: string; value: string; state: PoFieldState | null; onSave: (text: string) => void; placeholder?: string; inputMode?: "numeric"; maxLength?: number; className?: string }) {
  const [typed, setTyped] = useState<string | null>(null);
  const failed = state?.state === "failed" ? state : null;
  const commit = () => {
    const text = typed ?? failed?.text;   // leaving a failed one tries again
    if (text === undefined) return;
    setTyped(null);
    onSave(text.trim());
  };
  return (
    <div>
      <Input {...input} aria-label={label} value={typed ?? failed?.text ?? value} error={failed !== null && typed === null} onChange={e => setTyped(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
      <p aria-live="polite" className={`min-h-4 text-theme-xs ${failed ? "text-error-600" : "text-gray-500 dark:text-gray-400"}`}>
        {typed !== null || !state ? "" : state.state === "saving" ? "กำลังบันทึก…" : state.state === "saved" ? "✓ บันทึกแล้ว" : state.message}
      </p>
    </div>
  );
}

/** Order QTY against QTY: +n / -n, nothing when equal or not entered */
const Diff = ({ line }: { line: PoLine }) => {
  const n = line.orderQty === null ? 0 : line.orderQty - line.qty;
  return n === 0 ? null : <span className={`text-theme-xs tabular-nums ${n > 0 ? "text-brand-500" : "text-warning-600 dark:text-orange-400"}`}>{n > 0 ? "+" : ""}{n.toLocaleString()}</span>;
};

const LineBadge = ({ line }: { line: PoLine }) =>
  line.confirmed ? <Badge size="sm" color={line.orderQty ? "success" : "light"}>{line.orderQty ? "✓ ยืนยันแล้ว" : "ไม่สั่ง (0)"}</Badge>
    : <Badge size="sm" color="warning">{line.orderQty === null ? "ยังไม่กรอก" : "รอยืนยัน"}</Badge>;

/** who confirmed and when, + the QTY of that moment when it is not the QTY of now */
const ConfirmedBy = ({ line }: { line: PoLine }) => line.confirmedAt && (
  <p className="break-words text-theme-xs text-gray-500 dark:text-gray-400">
    {line.confirmedBy && `${line.confirmedBy} · `}{new Date(line.confirmedAt).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}
    {line.qtySnapshot !== line.qty && ` · QTY. ตอนยืนยัน ${line.qtySnapshot?.toLocaleString()}`}
  </p>
);

/** What is about to be confirmed: every line of the scope that is not confirmed yet, so the admin can check the numbers first. */
function ConfirmModal({ title, shop, lines, blocked, saving, onConfirm, onClose }: { title: string; shop: string; lines: PoLine[]; blocked: boolean; saving: boolean; onConfirm: () => Promise<string>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zero = lines.filter(l => l.orderQty === 0).length;
  const submit = async () => {
    setBusy(true);
    setError("");
    setError(await onConfirm());   // "" = done, the page has closed this
    setBusy(false);
  };
  const cell = "py-2 pl-3 align-top tabular-nums";
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} className="m-4 max-w-2xl">
      <div role="dialog" aria-modal="true" aria-labelledby="po-confirm-title">
        <ModalPanel>
          <ModalHeader>
            <h2 id="po-confirm-title" className="break-words text-lg font-semibold text-gray-800 dark:text-white/90">ยืนยันจำนวนสั่งซื้อ · {title}</h2>
            {isLink(shop) && <p className="break-all text-theme-xs text-gray-500 dark:text-gray-400">{shop}</p>}
            <p className="text-sm text-gray-500 dark:text-gray-400">{lines.length} ตัวเลือก · Order QTY รวม <b>{sumOrder(lines).toLocaleString()}</b>{zero > 0 && <> · <b>{zero}</b> ตัวเลือกเป็น 0 (ไม่สั่ง)</>}</p>
          </ModalHeader>
          <ModalBody className="space-y-4">
            <table className="w-full text-theme-sm text-gray-700 dark:text-gray-300">
              <thead>
                <tr className={`${BORDER} text-theme-xs text-gray-500 dark:text-gray-400`}>
                  <th className="py-2 text-start font-medium">สินค้า / ตัวเลือก</th><th className="py-2 pl-3 text-end font-medium">QTY.</th><th className="whitespace-nowrap py-2 pl-3 text-end font-medium">Order QTY.</th><th className="py-2 pl-3 text-start font-medium">Unit</th>
                </tr>
              </thead>
              <tbody>
                {lines.map(l => (
                  <tr key={lineKey(l)} className={BORDER}>
                    <td className="py-2 align-top"><p className="break-words font-medium text-gray-800 dark:text-white/90">{lineName(l)}</p>{l.sku && <p className="break-words text-theme-xs text-gray-500 dark:text-gray-400">{l.name}</p>}</td>
                    <td className={`${cell} text-end`}>{l.qty.toLocaleString()}</td>
                    <td className={`${cell} text-end`}><b>{l.orderQty?.toLocaleString() ?? "—"}</b> <Diff line={l} /></td>
                    <td className={`${cell} break-words`}>{l.unit || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-theme-sm text-gray-500 dark:text-gray-400">ยืนยันแล้วรายการจะย้ายไปแท็บ “ยืนยันแล้ว” และล็อก Order QTY กับ Unit (กด “แก้ไข” เพื่อปลดล็อกได้)</p>
          </ModalBody>
          <ModalFooter>
            {(error || blocked) && <p role="alert" className="w-full text-sm text-error-600">{error || "มีรายการที่ยังไม่ได้กรอก หรือบันทึกไม่สำเร็จ กรุณากลับไปแก้ก่อน"}</p>}
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" disabled={busy} onClick={onClose}>ยกเลิก</Button>
            <Button variant="green" size="sm" className="flex-1 sm:flex-none" disabled={busy || blocked || saving || lines.length === 0} onClick={() => void submit()}>{busy ? "กำลังยืนยัน…" : saving ? "กำลังบันทึก…" : "✓ ยืนยัน"}</Button>
          </ModalFooter>
        </ModalPanel>
      </div>
    </Modal>
  );
}

const Qty = ({ n }: { n: number }) => <span className={`tabular-nums ${n ? "font-semibold text-gray-800 dark:text-white/90" : "text-gray-500 dark:text-gray-400"}`}>{n.toLocaleString()}</span>;

// 9 columns: with px-2 the table still fits beside the menu at 1280
const TH = "whitespace-nowrap px-2 py-4 text-theme-xs font-medium text-gray-500 first:pl-4 last:pr-4 dark:text-gray-400";
const TD = "px-2 py-3 align-top text-theme-sm text-gray-700 dark:text-gray-300";
const BORDER = "border-b border-gray-100 dark:border-white/[0.05]";
const LOCKED = "bg-success-50 dark:bg-success-500/10";
/** colour on the cells, not on the row: a row would also colour the product cells that span the options after it */
const td = (options: PoLine[]) => `${TD} ${options.every(l => l.confirmed) ? LOCKED : ""}`;

// ─── page ────────────────────────────────────────────────────────────────────

export default function PurchaseOrder() {
  const [round, setRound] = useState("");   // "" = the newest round, the server picks it
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [shop, setShop] = useState(ALL);
  const [tab, setTab] = useState<Tab>("wait");
  const [ask, setAsk] = useState<{ action: "confirm" | "unlock"; scope: PoScope; title: string } | null>(null);
  const [filling, setFilling] = useState<string | null>(null);   // "12/40"
  const [unlocking, setUnlocking] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState<PoTab>("orders");   // the PO tab keeps this page's round
  const wide = useMinWidth(1024);   // ADR rule 10: table from lg, cards below; only one of them, each has the inputs
  const { data, isLoading, loadError, reload, field, save, setFailed, clearField, setConfirmed } = usePurchaseOrder(round);

  const ready = !isLoading && !loadError && data !== null;
  const lines = useMemo(() => (ready ? data.lines : []), [ready, data]);
  const filtered = useMemo(() => {
    const c = code.trim().toLowerCase(), n = name.trim().toLowerCase();
    return lines.filter(l =>
      (!c || l.sku.toLowerCase().includes(c)) &&
      (!n || l.name.toLowerCase().includes(n) || l.option.toLowerCase().includes(n)) &&
      inShop(l.shop, shop));
  }, [lines, code, name, shop]);
  const shown = useMemo(() => filtered.filter(l => inTab(l, tab)), [filtered, tab]);
  const groups = useMemo(() => groupBy(shown, l => l.shop).map(([s, ls]) => ({ shop: s, visible: ls.length, lines: lines.filter(l => l.shop === s), products: groupBy(ls, l => l.productId) })), [shown, lines]);
  const shops = useMemo(() => [...new Set(filtered.map(l => l.shop))].filter(Boolean), [filtered]);
  const confirmed = filtered.filter(l => l.confirmed).length;
  // not what is being saved, nor what the admin typed and still has to correct; a fill that failed counts as empty again
  const empty = filtered.filter(l => {
    const f = field(l, "orderQty");
    return !l.confirmed && l.orderQty === null && f?.state !== "saving" && !(f?.state === "failed" && f.text !== String(l.qty));
  });

  const count = (filter: string) => lines.filter(l => inShop(l.shop, filter)).length;
  const reset = () => { setCode(""); setName(""); setShop(ALL); };
  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setToast("คัดลอกลิงก์แล้ว");
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      setError("คัดลอกไม่สำเร็จ กรุณาลองใหม่");
    }
  };

  const edit = async (l: PoLine, name: keyof PoEdit, text: string) => {
    if (text === fieldText(l, name)) return clearField(l, name);
    if (name === "orderQty" && !/^\d{0,6}$/.test(text)) return setFailed(l, name, text, "ใส่ได้เฉพาะจำนวนเต็ม 0 – 999,999");
    const refused = await save(l, name, name === "unit" ? text : text === "" ? null : Number(text));
    if (refused && ["changed", "confirmed", "line_not_found"].includes(refused.code)) setError(refused.message);   // the row now shows what the other admin did, so the reason needs its own place
  };
  const fill = async () => {
    const todo = [...empty];
    let done = 0, failed = 0;
    // a few at a time: one request per line
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let l = todo.shift(); l; l = todo.shift()) {
        setFilling(`${done + failed}/${empty.length}`);
        if (await save(l, "orderQty", l.qty, true)) failed++; else done++;
      }
    }));
    setFilling(null);
    if (failed) setError(`ใส่ Order QTY ไม่สำเร็จ ${failed} จาก ${empty.length} รายการ กรุณาลองใหม่`);
    else setToast(`ใส่ Order QTY = QTY แล้ว ${done} รายการ`);
  };

  // everything about a scope is worked out from all lines of the round, not from what the filter shows: the server confirms them all
  const scopeOf = (scope: PoScope, on: boolean) => lines.filter(l => l.confirmed === on && inScope(l, scope));
  const isBlocked = (ls: PoLine[]) => ls.some(l => l.orderQty === null || field(l, "orderQty")?.state === "failed" || field(l, "unit")?.state === "failed");
  const waiting = ask?.action === "confirm" ? scopeOf(ask.scope, false) : [];
  const unlock = async (scope: PoScope, title: string) => {
    setAsk(null);
    setUnlocking(true);
    const message = await setConfirmed("unlock", scope);
    setUnlocking(false);
    if (message) setError(message); else setToast(`ปลดล็อก ${title} แล้ว`);
  };

  /** Confirm button of a scope, or its unlock button once there is nothing left to confirm (in the "confirmed" tab always). */
  const action = (scope: PoScope, title: string, label: string, doneLabel?: string) => {
    const left = scopeOf(scope, false);
    const button = left.length === 0 || (tab === "done" && scope.level !== "option")
      ? <Button variant="outline" size="sm" aria-label={`แก้ไข ${title}`} onClick={() => setAsk({ action: "unlock", scope, title })}>แก้ไข</Button>
      : <Button variant="green" size="sm" className="whitespace-nowrap" aria-label={`${label} ${title}`} disabled={isBlocked(left)} onClick={() => setAsk({ action: "confirm", scope, title })}>✓ {label}</Button>;
    if (scope.level === "option") return button;
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {left.length === 0 ? <Badge size="sm" color="success">✓ {doneLabel}</Badge> : scope.level === "shop" && <span className="text-theme-sm text-gray-500 dark:text-gray-400">{left.length} รายการรอยืนยัน</span>}
        {button}
      </div>
    );
  };
  const shopHead = (g: (typeof groups)[number]) => (
    <ShopHead shop={g.shop} lines={g.lines} visible={g.visible} onCopy={link => void copy(link)} action={action({ level: "shop", shop: g.shop }, `ร้าน ${shopName(g.shop)}`, "ยืนยันทั้งร้าน", "ยืนยันทั้งร้านแล้ว")} />
  );
  const productAction = (l: PoLine) => action({ level: "product", productId: l.productId }, `สินค้า ${l.sku || l.name}`, "ยืนยันสินค้านี้", "ยืนยันแล้ว");
  const optionAction = (l: PoLine) => action({ level: "option", productId: l.productId, variationId: l.variationId }, lineName(l), "ยืนยัน");
  const allDone = (scope: PoScope) => scopeOf(scope, false).length === 0;
  const orderInput = (l: PoLine) => <SaveInput label={`Order QTY ${lineName(l)}`} inputMode="numeric" placeholder="—" className="text-end" value={fieldText(l, "orderQty")} state={field(l, "orderQty")} onSave={text => void edit(l, "orderQty", text)} />;
  const unitInput = (l: PoLine) => <SaveInput label={`Unit ${lineName(l)}`} placeholder="หน่วย" maxLength={20} value={l.unit} state={field(l, "unit")} onSave={text => void edit(l, "unit", text)} />;

  return (
    <>
      <PageMeta title="Purchase Order | Jaonaichan Admin" description="What the customers ordered in a round, by shop, product and option" />
      <PageHeader
        title="Purchase Order"
        description="ดูจำนวนที่ลูกค้าสั่งจริง แล้วใส่จำนวนที่จะสั่งร้าน — QTY. นับเฉพาะคำสั่งซื้อที่ชำระบิล 1 แล้ว (ไม่รวมยกเลิก)"
        actions={
          <div className="w-full sm:w-72">
            <Label htmlFor="po-round" className="sr-only">รอบ / หมวด</Label>
            <SelectBox id="po-round" value={round || String(data?.round ?? "")} disabled={!data || filling !== null /* it saves line by line into this round */} onChange={v => { setRound(v); setShop(ALL); }}>
              {(!data || data.round === null) && <option value="" disabled>รอบ / หมวด</option>}
              {data?.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              {data?.ready && <option value="ready">{data.ready.name}</option>}
            </SelectBox>
          </div>
        }
      />

      <PoTabs tab={page} onChange={setPage} />
      <div className={page === "orders" ? "space-y-6" : "hidden"}>
        <section aria-label="ตัวกรอง" className="grid grid-cols-1 gap-4 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:grid-cols-2 sm:p-6 lg:flex lg:items-end">
          <SearchBox id="po-code" label="Product Code" value={code} placeholder="เช่น JNC24-01" onChange={setCode} />
          <SearchBox id="po-name" label="Product Name" value={name} placeholder="ชื่อสินค้า หรือ รสชาติ" onChange={setName} />
          <div className="min-w-0 lg:flex-1">
            <Label htmlFor="po-shop">Shop</Label>
            <SelectBox id="po-shop" value={shop} disabled={!ready} onChange={setShop}>
              <option value={ALL}>ทุกร้าน ({lines.length})</option>
              {ready && data.shops.filter(s => !isLink(s)).map(s => <option key={s} value={shopValue(s)}>{s} ({count(shopValue(s))})</option>)}
              {count(LINKS) > 0 && <option value={LINKS}>🔗 Link Shops ({count(LINKS)})</option>}
              {count(NONE) > 0 && <option value={NONE}>{NO_SHOP} ({count(NONE)})</option>}
            </SelectBox>
          </div>
          <Button variant="outline" size="sm" className="self-end" onClick={reset}>Reset</Button>
        </section>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          <Stat label="ยืนยันแล้ว" value={ready ? confirmed : null} note={`/ ${filtered.length.toLocaleString()} รายการ`} className="col-span-2 lg:col-span-1">
            <div role="progressbar" aria-label="ยืนยันแล้ว" aria-valuemin={0} aria-valuemax={filtered.length} aria-valuenow={confirmed} className="mt-2 h-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10">
              <div className="h-full bg-success-500" style={{ width: `${filtered.length ? (confirmed * 100) / filtered.length : 0}%` }} />
            </div>
          </Stat>
          <Stat label="จำนวนรายการ" value={ready ? filtered.length : null} />
          <Stat label="จำนวนร้าน" value={ready ? shops.length : null} note={`· ครบ ${shops.filter(s => allDone({ level: "shop", shop: s })).length}`} />
          <Stat label="QTY. รวม" value={ready ? sumQty(filtered) : null} />
          <Stat label="Order QTY. รวม" value={ready ? sumOrder(filtered) : null} />
        </div>

        <section aria-label="รายการสินค้า" className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          {loadError ? (
            <div className="px-4 py-12 text-center sm:px-6">
              <p className="mb-4 text-sm text-error-600">โหลดข้อมูลไม่สำเร็จ</p>
              <Button variant="outline" size="sm" onClick={() => void reload()}>ลองใหม่</Button>
            </div>
          ) : !ready ? (
            <p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>
          ) : (
            <>
              <div className={`${BORDER} space-y-3 p-4 sm:px-6`}>
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div role="tablist" aria-label="สถานะการยืนยัน" className="flex rounded-xl bg-gray-100 p-1 dark:bg-white/5">
                    {([["wait", "ยังไม่ยืนยัน", filtered.length - confirmed], ["done", "ยืนยันแล้ว", confirmed], ["all", "ทั้งหมด", filtered.length]] as const).map(([key, label, n]) => (
                      <button key={key} type="button" role="tab" id={`po-tab-${key}`} aria-selected={tab === key} aria-controls="po-lines" onClick={() => setTab(key)}
                        className={`h-10 flex-auto whitespace-nowrap rounded-lg px-2 text-sm sm:px-4 ${tab === key ? "bg-white font-medium text-gray-800 shadow-theme-xs dark:bg-gray-800 dark:text-white/90" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>
                        {label} ({n.toLocaleString()})
                      </button>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" disabled={filling !== null || empty.length === 0} onClick={() => void fill()}>{filling !== null ? `กำลังใส่… ${filling}` : "ใส่ Order QTY = QTY (ที่ยังว่าง)"}</Button>
                </div>
                <p className="text-theme-sm text-gray-500 dark:text-gray-400">กรอก Order QTY แล้วกด “ยืนยัน” ได้ 3 ระดับ: ตัวเลือก / สินค้า / ทั้งร้าน (ทั้งรอบ ไม่ขึ้นกับตัวกรอง) · 0 = ไม่สั่ง</p>
              </div>
              <div role="tabpanel" id="po-lines" aria-labelledby={`po-tab-${tab}`}>
                {shown.length === 0 ? (
                  <div className="px-4 py-12 text-center sm:px-6">
                    <p className="font-semibold text-gray-800 dark:text-white/90">{!lines.length ? "ยังไม่มีสินค้าในรอบ / หมวดนี้" : !filtered.length ? "ไม่พบรายการที่ค้นหา" : tab === "wait" ? "ยืนยันครบทุกรายการตามตัวกรองแล้ว" : "ยังไม่มีรายการที่ยืนยัน"}</p>
                    <p className="text-sm text-gray-500 dark:text-gray-400">{!lines.length ? "แสดงเฉพาะสินค้าที่เผยแพร่แล้วและไม่ได้ซ่อนจากหน้าร้าน" : !filtered.length ? "ลองเปลี่ยนคำค้นหา หรือกด Reset" : ""}</p>
                  </div>
                ) : wide ? (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader className={BORDER}>
                        <TableRow>
                          {["รูปสินค้า", "Product Code", "Product Name", "Shop", "Option / Flavor"].map(h => <TableCell key={h} isHeader className={`${TH} text-start`}>{h}</TableCell>)}
                          <TableCell isHeader className={`${TH} text-end`}>QTY.</TableCell>
                          <TableCell isHeader className={`${TH} text-start`}>Unit</TableCell>
                          <TableCell isHeader className={`${TH} text-end`}>Order QTY.</TableCell>
                          <TableCell isHeader className={`${TH} text-start`}>สถานะ</TableCell>
                        </TableRow>
                      </TableHeader>
                      {groups.map(g => (
                        <TableBody key={g.shop}>
                          <TableRow className={`${BORDER} ${allDone({ level: "shop", shop: g.shop }) ? LOCKED : "bg-gray-50 dark:bg-white/[0.02]"}`}>
                            <TableCell colSpan={9} className="px-4 py-2">{shopHead(g)}</TableCell>
                          </TableRow>
                          {g.products.map(([, options]) => options.map((l, i) => (
                            <TableRow key={lineKey(l)} className={BORDER}>
                              {i === 0 && (
                                <>
                                  <TableCell rowSpan={options.length} className={`${td(options)} pl-4`}><Thumb src={l.image} /></TableCell>
                                  <TableCell rowSpan={options.length} className={`${td(options)} whitespace-nowrap font-mono`}>{l.sku || "—"}</TableCell>
                                  <TableCell rowSpan={options.length} className={`${td(options)} space-y-2`}><p className="break-words font-semibold">{l.name}</p>{productAction(l)}</TableCell>
                                  <TableCell rowSpan={options.length} className={td(options)}><p title={l.shop} className="max-w-20 truncate">{isLink(l.shop) && "🔗 "}{l.shop.replace(/^https?:\/\/(www\.)?/i, "") || NO_SHOP}</p></TableCell>
                                </>
                              )}
                              <TableCell className={`${td([l])} break-words`}>{l.option}</TableCell>
                              <TableCell className={`${td([l])} text-end`}><Qty n={l.qty} /></TableCell>
                              <TableCell className={td([l])}>{l.confirmed ? l.unit || "—" : <div className="w-20">{unitInput(l)}</div>}</TableCell>
                              <TableCell className={`${td([l])} text-end`}>{l.confirmed ? <Qty n={l.orderQty ?? 0} /> : <div className="ml-auto w-24">{orderInput(l)}</div>} <Diff line={l} /></TableCell>
                              <TableCell className={`${td([l])} pr-4`}><div className="w-28 space-y-2"><LineBadge line={l} />{optionAction(l)}<ConfirmedBy line={l} /></div></TableCell>
                            </TableRow>
                          )))}
                        </TableBody>
                      ))}
                    </Table>
                  </div>
                ) : (
                  <ul>{/* one block per shop, one card per product */}
                    {groups.map(g => (
                      <li key={g.shop}>
                        <div className={`${BORDER} px-4 py-3 sm:px-6 ${allDone({ level: "shop", shop: g.shop }) ? LOCKED : "bg-gray-50 dark:bg-white/[0.02]"}`}>{shopHead(g)}</div>
                        <ul>
                          {g.products.map(([id, options]) => (
                            <li key={id} className={`${BORDER} space-y-3 p-4 sm:px-6`}>
                              <div className="flex items-center gap-3">
                                <Thumb src={options[0].image} />
                                <div className="min-w-0">
                                  <p className="font-mono text-theme-xs text-gray-500 dark:text-gray-400">{options[0].sku || "—"}</p>
                                  <p className="break-words font-semibold text-gray-800 dark:text-white/90">{options[0].name}</p>
                                </div>
                              </div>
                              {productAction(options[0])}
                              <ul className="space-y-3">
                                {options.map(l => (
                                  <li key={lineKey(l)} className={`space-y-2 rounded-xl border border-gray-200 p-3 text-theme-sm text-gray-700 dark:border-gray-800 dark:text-gray-300 ${l.confirmed ? LOCKED : ""}`}>
                                    <div className="flex items-baseline gap-3">
                                      <span className="min-w-0 flex-1 break-words font-medium">{l.option}</span>
                                      <span className="shrink-0">QTY. <Qty n={l.qty} /></span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                      <div><p className="text-theme-xs text-gray-500 dark:text-gray-400">Order QTY. <Diff line={l} /></p>{l.confirmed ? <Qty n={l.orderQty ?? 0} /> : orderInput(l)}</div>
                                      <div className="min-w-0"><p className="text-theme-xs text-gray-500 dark:text-gray-400">Unit</p>{l.confirmed ? <p className="break-words">{l.unit || "—"}</p> : unitInput(l)}</div>
                                    </div>
                                    <div className="flex items-center justify-between gap-3">
                                      <div className="min-w-0 space-y-1"><LineBadge line={l} /><ConfirmedBy line={l} /></div>
                                      <div className="shrink-0">{optionAction(l)}</div>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>

        {ready && data.orphans.length > 0 && (
          <details className="group rounded-2xl border border-warning-300 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 p-4 text-sm font-medium text-gray-800 dark:text-white/90 sm:px-6">
              <ChevronDownIcon className="size-5 shrink-0 group-open:rotate-180" aria-hidden="true" />
              ชำระแล้วแต่ไม่อยู่ในรายการขาย ({data.orphans.length} รายการ · QTY {data.orphans.reduce((n, o) => n + o.qty, 0).toLocaleString()})
            </summary>
            <div className="space-y-2 px-4 pb-4 sm:px-6">
              <p className="text-theme-sm text-gray-500 dark:text-gray-400">ลูกค้าชำระบิล 1 แล้ว แต่สินค้าหรือตัวเลือกไม่ได้เปิดขาย จึงกรอก Order QTY ไม่ได้ ถ้าต้องสั่ง ให้เปิดขายสินค้านั้นก่อน</p>
              <ul>
                {data.orphans.map(o => (
                  <li key={lineKey(o)} className={`${BORDER} flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-theme-sm text-gray-700 last:border-b-0 dark:text-gray-300`}>
                    <span className="w-full break-words sm:w-auto sm:min-w-0 sm:flex-1"><span className="font-mono">{o.sku || "—"}</span> {o.name}{o.option !== "-" && ` · ${o.option}`}</span>
                    <span className="text-gray-500 dark:text-gray-400">{REASON[o.reason]}</span>
                    <span className="ml-auto shrink-0">QTY. <Qty n={o.qty} /></span>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )}
      </div>

      {ask?.action === "confirm" && (
        <ConfirmModal
          title={ask.title}
          shop={ask.scope.level === "shop" ? ask.scope.shop : ""}
          lines={waiting}
          blocked={isBlocked(waiting)}
          saving={waiting.some(l => field(l, "orderQty")?.state === "saving" || field(l, "unit")?.state === "saving")}
          onConfirm={async () => {
            const message = await setConfirmed("confirm", ask.scope, waiting);
            if (!message) { setAsk(null); setToast(`ยืนยัน ${ask.title} แล้ว`); }
            return message;
          }}
          onClose={() => setAsk(null)}
        />
      )}
      <AlertModal
        isOpen={ask?.action === "unlock"}
        onClose={() => setAsk(null)}
        title={`แก้ไข ${ask?.title}?`}
        message={`ปลดล็อก ${ask ? scopeOf(ask.scope, true).length : 0} ตัวเลือก เพื่อแก้ Order QTY / Unit แล้วต้องกดยืนยันใหม่ รายการจะกลับไปแท็บ “ยังไม่ยืนยัน” และหายจากใบสั่งซื้อจนกว่าจะยืนยันอีกครั้ง`}
        confirmLabel="ปลดล็อก"
        cancelLabel="ยกเลิก"
        onConfirm={() => { if (ask) void unlock(ask.scope, ask.title); }}
      />
      {unlocking && <PageSpinner />}

      {page === "export" && (ready
        ? <Suspense fallback={<p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>}><PurchaseOrderExport key={String(data.round)} lines={lines} roundKey={String(data.round)} roundLabel={(data.round === "ready" ? data.ready?.name : data.rounds.find(r => r.id === data.round)?.name) ?? ""} /></Suspense>
        : <p className="py-12 text-center text-sm text-gray-400">{loadError ? "โหลดข้อมูลไม่สำเร็จ" : "กำลังโหลด…"}</p>)}
      {toast && <Toast message={toast} onHide={() => setToast("")} />}
      <AlertModal isOpen={error !== ""} onClose={() => setError("")} variant="error" message={error} />
    </>
  );
}
