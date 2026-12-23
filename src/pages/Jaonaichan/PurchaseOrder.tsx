import { type ReactNode, useMemo, useState } from "react";
import PageHeader from "../../components/common/PageHeader";
import PageMeta from "../../components/common/PageMeta";
import Input from "../../components/form/input/InputField";
import Label from "../../components/form/Label";
import Button from "../../components/ui/button/Button";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import { CatIcon } from "../../components/ui/PetIcons";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../../components/ui/table";
import Toast from "../../components/ui/toast/Toast";
import { usePurchaseOrder } from "../../hooks/jaonaichan/usePurchaseOrder";
import { ChevronDownIcon, CopyIcon, SearchOneIcon } from "../../icons";
import type { PoLine } from "../../interfaces/purchase-order.jaonaichan";
import PoTabs, { type PoTab } from "../../components/jaonaichan/PoTabs";
import { lazy, Suspense } from "react";

const PurchaseOrderExport = lazy(() => import("./PurchaseOrderExport"));   // tab 2 (document + export) is fetched when it is opened

// Trello "Inventory > Purchase Order", phase 1: what the customers of a round really ordered, read only.
// Order QTY + confirm (phase 2) and the PO document + export (phase 3) come later.

const NO_SHOP = "(ไม่ระบุร้าน)";
const isLink = (shop: string) => /^https?:\/\//i.test(shop);

// values of the shop filter; a real shop gets a prefix, so no name can pass for one of the others
const ALL = "", LINKS = "links", NONE = "none", shopValue = (shop: string) => `shop:${shop}`;
const inShop = (shop: string, filter: string) =>
  filter === ALL || (filter === LINKS ? isLink(shop) : filter === NONE ? shop === "" : shopValue(shop) === filter);

const sumQty = (lines: PoLine[]) => lines.reduce((n, l) => n + l.qty, 0);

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

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
      <p className="text-theme-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-gray-800 dark:text-white/90">{value === null ? "—" : value.toLocaleString()}</p>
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

/** a named shop as text; a link shop as the whole link, which opens, + a copy button */
function ShopHead({ shop, lines, onCopy }: { shop: string; lines: PoLine[]; onCopy: (link: string) => void }) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:gap-3">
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
      <p className="shrink-0 text-theme-sm text-gray-500 dark:text-gray-400">{new Set(lines.map(l => l.productId)).size} สินค้า · {lines.length} ตัวเลือก · QTY {sumQty(lines).toLocaleString()}</p>
    </div>
  );
}

const Qty = ({ n }: { n: number }) => <span className={`tabular-nums ${n ? "font-semibold text-gray-800 dark:text-white/90" : "text-gray-500 dark:text-gray-400"}`}>{n.toLocaleString()}</span>;

const TH = "whitespace-nowrap p-4 text-theme-xs font-medium text-gray-500 first:pl-6 last:pr-6 dark:text-gray-400";
const TD = "p-4 align-top text-theme-sm text-gray-700 dark:text-gray-300";
const BORDER = "border-b border-gray-100 dark:border-white/[0.05]";

// ─── page ────────────────────────────────────────────────────────────────────

export default function PurchaseOrder() {
  const [round, setRound] = useState("");   // "" = the newest round, the server picks it
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [shop, setShop] = useState(ALL);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<PoTab>("orders");   // the PO tab keeps this page's round
  const { data, isLoading, loadError, reload } = usePurchaseOrder(round);

  const ready = !isLoading && !loadError && data !== null;
  const lines = useMemo(() => (ready ? data.lines : []), [ready, data]);
  const shown = useMemo(() => {
    const c = code.trim().toLowerCase(), n = name.trim().toLowerCase();
    return lines.filter(l =>
      (!c || l.sku.toLowerCase().includes(c)) &&
      (!n || l.name.toLowerCase().includes(n) || l.option.toLowerCase().includes(n)) &&
      inShop(l.shop, shop));
  }, [lines, code, name, shop]);
  const groups = useMemo(() => groupBy(shown, l => l.shop).map(([s, ls]) => ({ shop: s, lines: ls, products: groupBy(ls, l => l.productId) })), [shown]);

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

  return (
    <>
      <PageMeta title="Purchase Order | Jaonaichan Admin" description="What the customers ordered in a round, by shop, product and option" />
      <PageHeader
        title="Purchase Order"
        description="ดูจำนวนที่ลูกค้าสั่งจริงของแต่ละรอบ — QTY. นับเฉพาะคำสั่งซื้อที่ชำระบิล 1 แล้ว (ไม่รวมยกเลิก)"
        actions={
          <div className="w-full sm:w-72">
            <Label htmlFor="po-round" className="sr-only">รอบ / หมวด</Label>
            <SelectBox id="po-round" value={round || String(data?.round ?? "")} disabled={!data} onChange={v => { setRound(v); setShop(ALL); }}>
              {(!data || data.round === null) && <option value="" disabled>รอบ / หมวด</option>}
              {data?.rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              {data?.ready && <option value="ready">{data.ready.name}</option>}
            </SelectBox>
          </div>
        }
      />

      <PoTabs tab={tab} onChange={setTab} />
      <div className={tab === "orders" ? "space-y-6" : "hidden"}>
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

        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <Stat label="จำนวนรายการ" value={ready ? shown.length : null} />
          <Stat label="จำนวนร้าน" value={ready ? groups.filter(g => g.shop !== "").length : null} />
          <Stat label="QTY. รวม" value={ready ? sumQty(shown) : null} />
        </div>

        <section aria-label="รายการสินค้า" className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          {loadError ? (
            <div className="px-4 py-12 text-center sm:px-6">
              <p className="mb-4 text-sm text-error-600">โหลดข้อมูลไม่สำเร็จ</p>
              <Button variant="outline" size="sm" onClick={() => void reload()}>ลองใหม่</Button>
            </div>
          ) : !ready ? (
            <p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>
          ) : shown.length === 0 ? (
            <div className="px-4 py-12 text-center sm:px-6">
              <p className="font-semibold text-gray-800 dark:text-white/90">{lines.length ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีสินค้าในรอบ / หมวดนี้"}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{lines.length ? "ลองเปลี่ยนคำค้นหา หรือกด Reset" : "แสดงเฉพาะสินค้าที่เผยแพร่แล้วและไม่ได้ซ่อนจากหน้าร้าน"}</p>
            </div>
          ) : (
            <>
              {/* lg and up: table */}
              <div className="hidden overflow-x-auto lg:block">
                <Table>
                  <TableHeader className={BORDER}>
                    <TableRow>
                      {["รูปสินค้า", "Product Code", "Product Name", "Shop", "Option / Flavor"].map(h => <TableCell key={h} isHeader className={`${TH} text-start`}>{h}</TableCell>)}
                      <TableCell isHeader className={`${TH} text-end`}>QTY.</TableCell>
                      <TableCell isHeader className={`${TH} text-start`}>Unit</TableCell>
                    </TableRow>
                  </TableHeader>
                  {groups.map(g => (
                    <TableBody key={g.shop}>
                      <TableRow className={`${BORDER} bg-gray-50 dark:bg-white/[0.02]`}>
                        <TableCell colSpan={7} className="px-6 py-2"><ShopHead shop={g.shop} lines={g.lines} onCopy={link => void copy(link)} /></TableCell>
                      </TableRow>
                      {g.products.map(([id, options]) => options.map((l, i) => (
                        <TableRow key={`${id}/${l.variationId}`} className={BORDER}>
                          {i === 0 && (
                            <>
                              <TableCell rowSpan={options.length} className={`${TD} pl-6`}><Thumb src={l.image} /></TableCell>
                              <TableCell rowSpan={options.length} className={`${TD} whitespace-nowrap font-mono`}>{l.sku || "—"}</TableCell>
                              <TableCell rowSpan={options.length} className={`${TD} font-semibold`}>{l.name}</TableCell>
                              <TableCell rowSpan={options.length} className={TD}><p title={l.shop} className="max-w-40 truncate">{isLink(l.shop) && "🔗 "}{l.shop.replace(/^https?:\/\/(www\.)?/i, "") || NO_SHOP}</p></TableCell>
                            </>
                          )}
                          <TableCell className={TD}>{l.option}</TableCell>
                          <TableCell className={`${TD} text-end`}><Qty n={l.qty} /></TableCell>
                          <TableCell className={`${TD} pr-6`}>{l.unit || "—"}</TableCell>
                        </TableRow>
                      )))}
                    </TableBody>
                  ))}
                </Table>
              </div>

              {/* below lg: one block per shop, one card per product */}
              <ul className="lg:hidden">
                {groups.map(g => (
                  <li key={g.shop}>
                    <div className={`${BORDER} bg-gray-50 px-4 py-2 dark:bg-white/[0.02] sm:px-6`}><ShopHead shop={g.shop} lines={g.lines} onCopy={link => void copy(link)} /></div>
                    <ul>
                      {g.products.map(([id, options]) => (
                        <li key={id} className={`${BORDER} space-y-2 p-4 sm:px-6`}>
                          <div className="flex items-center gap-3">
                            <Thumb src={options[0].image} />
                            <div className="min-w-0">
                              <p className="font-mono text-theme-xs text-gray-500 dark:text-gray-400">{options[0].sku || "—"}</p>
                              <p className="break-words font-semibold text-gray-800 dark:text-white/90">{options[0].name}</p>
                            </div>
                          </div>
                          <ul className="space-y-2">
                            {options.map(l => (
                              <li key={l.variationId} className="flex items-baseline gap-3 text-theme-sm text-gray-700 dark:text-gray-300">
                                <span className="min-w-0 flex-1 break-words">{l.option}</span>
                                <span className="shrink-0">QTY. <Qty n={l.qty} /></span>
                                <span className="shrink-0 text-gray-500 dark:text-gray-400">Unit {l.unit || "—"}</span>
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {tab === "export" && (ready
        ? <Suspense fallback={<p className="py-12 text-center text-sm text-gray-400">กำลังโหลด…</p>}><PurchaseOrderExport key={String(data.round)} lines={lines} roundKey={String(data.round)} roundLabel={(data.round === "ready" ? data.ready?.name : data.rounds.find(r => r.id === data.round)?.name) ?? ""} /></Suspense>
        : <p className="py-12 text-center text-sm text-gray-400">{loadError ? "โหลดข้อมูลไม่สำเร็จ" : "กำลังโหลด…"}</p>)}
      {toast && <Toast message={toast} onHide={() => setToast("")} />}
      <AlertModal isOpen={error !== ""} onClose={() => setError("")} variant="error" message={error} />
    </>
  );
}
