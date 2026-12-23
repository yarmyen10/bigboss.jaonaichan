import { type ReactNode, useMemo, useRef, useState } from "react";
import Input from "../../components/form/input/InputField";
import Label from "../../components/form/Label";
import PoDocument from "../../components/jaonaichan/PoDocument";
import PoTranslationsModal from "../../components/jaonaichan/PoTranslationsModal";
import Button from "../../components/ui/button/Button";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import Toast from "../../components/ui/toast/Toast";
import { usePoTranslations } from "../../hooks/jaonaichan/usePoTranslations";
import { ChevronDownIcon } from "../../icons";
import type { PoLang, PurchaseOrderExportProps } from "../../interfaces/purchase-order-export.jaonaichan";
import {
  ALL_SHOPS, LANGS, LINK_SHOPS, NO_SHOP, buildDoc, buildWarnings, defaultPoNo, isLink, linesOfShop, poFileName, poLines, shopValue, termsOf, todayIso,
} from "../../utils/poDocument";

// Trello "Inventory > Purchase Order", phase 3, tab "2. PO & Export": the PO document of the confirmed lines in Thai / English / Chinese, as PNG, PDF or Excel.
// The picture libraries are loaded (import()) only when an export button is pressed: see utils/poPng.ts, poPdf.ts, poXlsx.ts.

type Format = "png" | "pdf" | "xlsx";
const FORMATS: { id: Format; label: string }[] = [{ id: "png", label: "PNG" }, { id: "pdf", label: "PDF" }, { id: "xlsx", label: "Excel" }];

// the shared Select keeps its own value: this one follows ours (the round, and so the shops, change under it)
function SelectBox({ id, value, onChange, children }: { id: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="h-11 w-full appearance-none truncate rounded-lg border border-gray-300 bg-white px-4 py-2.5 pr-11 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
      >
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-gray-700 dark:text-gray-400" aria-hidden="true" />
    </div>
  );
}

export default function PurchaseOrderExport({ lines, roundLabel }: PurchaseOrderExportProps) {
  const [lang, setLang] = useState<PoLang>("th");
  const [filter, setFilter] = useState(ALL_SHOPS);
  const [date, setDate] = useState(() => todayIso());
  const [poNoEdit, setPoNoEdit] = useState<string | null>(null);   // null = the default, which follows the date until it is typed over
  const [onlyConfirmed, setOnlyConfirmed] = useState(true);
  const [busy, setBusy] = useState<Format | "">("");
  const [translating, setTranslating] = useState(false);
  const [toast, setToast] = useState({ text: "", ms: 3000 });
  const [error, setError] = useState("");
  const docRef = useRef<HTMLDivElement>(null);
  const { dict, loaded, loadError, reload, save } = usePoTranslations();

  const poNo = poNoEdit ?? defaultPoNo(date);
  const shops = useMemo(() => [...new Set(lines.map(l => l.shop).filter(s => s !== "" && !isLink(s)))].sort((a, b) => a.localeCompare(b)), [lines]);
  // a filter that is not in the list any more (another round) is "all shops"
  const shown = filter === ALL_SHOPS || filter === LINK_SHOPS || filter === NO_SHOP || shops.some(s => shopValue(s) === filter) ? filter : ALL_SHOPS;
  const scope = useMemo(() => linesOfShop(lines, shown), [lines, shown]);
  const used = useMemo(() => poLines(scope, onlyConfirmed), [scope, onlyConfirmed]);
  const doc = useMemo(() => buildDoc(used, { lang, filter: shown, poNo, date, dict }), [used, lang, shown, poNo, date, dict]);
  const warn = useMemo(() => buildWarnings(scope, used, { lang, onlyConfirmed, dict }), [scope, used, lang, onlyConfirmed, dict]);
  const terms = useMemo(() => termsOf(used), [used]);
  // the shop list shows how many lines each shop would put in the PO
  const eligible = useMemo(() => poLines(lines, onlyConfirmed), [lines, onlyConfirmed]);
  const count = (f: string) => linesOfShop(eligible, f).length;

  const warnings: ReactNode[] = [];
  if (warn.unconfirmed) warnings.push(onlyConfirmed ? `ยังมี ${warn.unconfirmed.toLocaleString()} รายการที่ยังไม่ยืนยัน (ไม่อยู่ในใบนี้)` : `ใบนี้มี ${warn.unconfirmed.toLocaleString()} รายการที่ยังไม่ยืนยัน`);
  if (warn.missing.length) warnings.push(`${warn.missing.length} คำยังไม่มีคำแปล${lang === "cn" ? "จีน" : "อังกฤษ"} — ใช้ภาษาไทยแทน: ${warn.missing.slice(0, 5).join(", ")}${warn.missing.length > 5 ? " …" : ""} (กด “ตรวจ / แก้คำแปล”)`);
  if (warn.noShop) warnings.push(`${warn.noShop.toLocaleString()} สินค้าไม่ระบุร้าน (อยู่ในกลุ่ม “(ไม่ระบุร้าน)”)`);
  if (warn.noUnit) warnings.push(`${warn.noUnit.toLocaleString()} รายการที่หน่วยว่าง`);
  if (loadError) warnings.push(
    <>โหลดคำแปลไม่สำเร็จ — ใช้ภาษาไทยแทนทุกคำ <button type="button" onClick={() => void reload()} className="min-h-10 font-medium text-brand-500 underline hover:text-brand-600">ลองใหม่</button></>,
  );

  const say = (text: string, ms = 3000) => setToast({ text, ms });
  const canExport = doc.lineCount > 0 && busy === "" && (lang === "th" || loaded);

  const run = async (format: Format) => {
    const el = docRef.current;
    if (!el || busy) return;
    setBusy(format);
    try {
      const name = poFileName(poNo, shown, lang, format);
      const { loadThumbs } = await import("../../utils/poExportShared");
      const pictures = doc.sections.flatMap(s => s.groups).filter(g => g.image);
      const thumbs = await loadThumbs(pictures);
      let noPicture = new Set(pictures.map(g => g.image)).size - thumbs.size;
      // the picture libraries come with their own file, fetched only now
      if (format === "png") await (await import("../../utils/poPng")).exportPng(el, name, thumbs);
      else if (format === "pdf") await (await import("../../utils/poPdf")).exportPdf(el, name, thumbs, doc);
      else noPicture = await (await import("../../utils/poXlsx")).exportXlsx(doc, name, thumbs);
      if (noPicture > 0) say(`ดาวน์โหลดแล้ว แต่ใส่รูปไม่ได้ ${noPicture} รายการ (ดึงรูปจากเซิร์ฟเวอร์ไม่ได้)`, 6000);
      else say("ดาวน์โหลดแล้ว");
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      setError(err instanceof Error && err.message.startsWith("ใบสั่งซื้อยาว") ? err.message : "สร้างไฟล์ไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-6">
      <section aria-label="ตั้งค่าใบสั่งซื้อ" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
        <p className="text-sm text-gray-500 dark:text-gray-400">รอบ / หมวด: <span className="font-medium text-gray-800 dark:text-white/90">{roundLabel}</span></p>

        <div>
          <Label>ภาษา</Label>
          <div role="group" aria-label="ภาษาใบสั่งซื้อ" className="grid grid-cols-3 gap-2 sm:max-w-sm">
            {LANGS.map(l => (
              <button
                key={l.value}
                type="button"
                aria-pressed={lang === l.value}
                onClick={() => setLang(l.value)}
                className={`h-11 rounded-lg text-sm font-medium transition ${lang === l.value ? "bg-brand-500 text-white shadow-theme-xs" : "bg-white text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/[0.03]"}`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="min-w-0">
            <Label htmlFor="po-doc-shop">Shop</Label>
            <SelectBox id="po-doc-shop" value={shown} onChange={setFilter}>
              <option value={ALL_SHOPS}>ทุกร้าน ({eligible.length})</option>
              {shops.map(s => <option key={s} value={shopValue(s)}>{s} ({count(shopValue(s))})</option>)}
              {lines.some(l => isLink(l.shop)) && <option value={LINK_SHOPS}>🔗 Link Shops ({count(LINK_SHOPS)})</option>}
              {lines.some(l => l.shop === "") && <option value={NO_SHOP}>(ไม่ระบุร้าน) ({count(NO_SHOP)})</option>}
            </SelectBox>
          </div>
          <div>
            <Label htmlFor="po-doc-no">เลขที่ PO</Label>
            <Input id="po-doc-no" value={poNo} maxLength={60} onChange={e => setPoNoEdit(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="po-doc-date">วันที่</Label>
            <Input id="po-doc-date" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} />
          </div>
        </div>

        <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" className="size-5 shrink-0 accent-brand-500" checked={onlyConfirmed} onChange={e => setOnlyConfirmed(e.target.checked)} />
          เฉพาะรายการที่ยืนยันแล้วและ Order QTY &gt; 0
        </label>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="outline" size="sm" onClick={() => setTranslating(true)} disabled={!loaded}>ตรวจ / แก้คำแปล</Button>
          <div role="group" aria-label="Export" className="grid grid-cols-3 gap-3 sm:flex">
            {FORMATS.map(f => (
              <Button key={f.id} variant="outline" size="sm" disabled={!canExport} onClick={() => void run(f.id)}>{busy === f.id ? "กำลังสร้าง…" : f.label}</Button>
            ))}
          </div>
        </div>
      </section>

      {warnings.length > 0 && (
        <section aria-label="คำเตือน" className="rounded-2xl border border-warning-200 bg-warning-50 p-4 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-orange-300 sm:p-6">
          <ul className="space-y-1">{warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}</ul>
        </section>
      )}

      <section aria-label="ตัวอย่างใบสั่งซื้อ" className="rounded-2xl border border-gray-200 bg-gray-100 p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
        {/* the sheet is A4 wide whatever the screen: on a phone it scrolls here, never the page */}
        <div tabIndex={0} role="region" aria-label="เลื่อนดูใบสั่งซื้อ" className="overflow-x-auto">
          <div className="mx-auto w-fit shadow-lg">
            <PoDocument doc={doc} ref={docRef} />
          </div>
        </div>
      </section>

      {translating && (
        <PoTranslationsModal
          terms={terms}
          dict={dict}
          onClose={() => setTranslating(false)}
          onSave={save}
          onSaved={() => { setTranslating(false); say("บันทึกคำแปลแล้ว"); }}
        />
      )}
      {toast.text && <Toast message={toast.text} ms={toast.ms} onHide={() => say("")} />}
      <AlertModal isOpen={error !== ""} onClose={() => setError("")} variant="error" message={error} />
    </div>
  );
}
