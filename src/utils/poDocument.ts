import type { PoDoc, PoDocLabels, PoDocSection, PoExportLine, PoLang, PoShopFilter, PoTranslation, PoWarnings } from "../interfaces/purchase-order-export.jaonaichan";

// The Purchase Order document (business-rules §6-§9): which lines go in, how they are grouped, and every word in the chosen language.
// Pure functions: the page, the PNG / PDF and the Excel all read the same PoDoc.

export const PO_DOC_WIDTH = 794;   // 210 mm at 96 dpi; w-198.5 below is the same number

const FONT_LATIN = '"Segoe UI", "Leelawadee UI", Tahoma, "Noto Sans Thai", "Noto Sans", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Hiragino Sans GB", system-ui, sans-serif';
const FONT_CN = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Noto Sans SC", "Hiragino Sans GB", "Segoe UI", "Leelawadee UI", Tahoma, "Noto Sans Thai", system-ui, sans-serif';
export const poFont = (lang: PoLang) => (lang === "cn" ? FONT_CN : FONT_LATIN);

export const LANGS: { value: PoLang; label: string }[] = [
  { value: "th", label: "ไทย" },
  { value: "en", label: "English" },
  { value: "cn", label: "中文" },
];

export const LABELS: Record<PoLang, PoDocLabels> = {
  th: { title: "ใบสั่งซื้อสินค้า", no: "เลขที่", date: "วันที่", image: "รูป", code: "รหัสสินค้า", name: "ชื่อสินค้า", option: "ตัวเลือก", qty: "จำนวน", unit: "หน่วย",
    total: "รวม", items: "รายการ", totalQty: "จำนวนรวม", shopTotal: "รวมร้านนี้", sign: "ผู้สั่งซื้อ", allShops: "ทุกร้าน", linkShops: "ร้านที่เป็นลิงก์", noShop: "(ไม่ระบุร้าน)", none: "ไม่มีรายการในใบสั่งซื้อ" },
  en: { title: "PURCHASE ORDER", no: "PO No.", date: "Date", image: "Image", code: "Code", name: "Product", option: "Option", qty: "Qty", unit: "Unit",
    total: "Total", items: "items", totalQty: "Total qty", shopTotal: "Shop total", sign: "Ordered by", allShops: "All shops", linkShops: "Link shops", noShop: "(No shop)", none: "No items in this purchase order" },
  cn: { title: "采购单", no: "单号", date: "日期", image: "图片", code: "商品编号", name: "商品名称", option: "款式", qty: "数量", unit: "单位",
    total: "共", items: "项", totalQty: "总数量", shopTotal: "本店合计", sign: "采购人", allShops: "全部店铺", linkShops: "链接店铺", noShop: "(未指定店铺)", none: "采购单中没有商品" },
};

export const ALL_SHOPS = "", LINK_SHOPS = "links", NO_SHOP = "none";
export const shopValue = (shop: string): PoShopFilter => `shop:${shop}`;
export const isLink = (shop: string) => /^https?:\/\//i.test(shop);
const inShop = (shop: string, filter: PoShopFilter) =>
  filter === ALL_SHOPS || (filter === LINK_SHOPS ? isLink(shop) : filter === NO_SHOP ? shop === "" : shopValue(shop) === filter);
export const linesOfShop = (lines: PoExportLine[], filter: PoShopFilter) => lines.filter(l => inShop(l.shop, filter));

const hasThai = (s: string) => /[\u0E00-\u0E7F]/.test(s);
const pad = (n: number) => String(n).padStart(2, "0");

/** today as yyyy-mm-dd, local time (what <input type="date"> reads) */
export const todayIso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** PO-YYMMDD-01 for a yyyy-mm-dd date; the number of the day is made on this page, nothing is stored */
export const defaultPoNo = (iso: string) => {
  const [y = "", m = "", d = ""] = iso.split("-");
  return `PO-${y.slice(2)}${m}${d}-01`;
};
const showDate = (iso: string) => { const [y = "", m = "", d = ""] = iso.split("-"); return iso ? `${d}/${m}/${y}` : ""; };

/** what goes in the PO: confirmed with Order QTY > 0; with `onlyConfirmed` off, every line with an Order QTY > 0 (§7) */
export const poLines = (lines: PoExportLine[], onlyConfirmed: boolean) =>
  lines.filter(l => (l.orderQty ?? 0) > 0 && (!onlyConfirmed || l.confirmed === true));

/** a word as the document prints it: the dictionary's word in `lang`, else the Thai text. "" and "-" stay as they are. */
export function translate(text: string, lang: PoLang, dict: Map<string, PoTranslation>): string {
  const t = text.trim();
  if (lang === "th" || t === "" || t === "-") return text;
  return dict.get(t)?.[lang]?.trim() || text;
}

/** the words of the document that may need a translation: product names, options (not "-"), units */
export function termsOf(lines: PoExportLine[]): string[] {
  const set = new Set<string>();
  for (const l of lines) for (const t of [l.name, l.option, l.unit]) if (t.trim() !== "" && t.trim() !== "-") set.add(t.trim());
  return [...set];
}

/** a word is missing when it has Thai letters and the dictionary has nothing for `lang` (Latin / number / Chinese words are printed as they are) */
export const isMissing = (term: string, lang: PoLang, dict: Map<string, PoTranslation>) =>
  lang !== "th" && hasThai(term) && !dict.get(term)?.[lang]?.trim();

export function buildDoc(lines: PoExportLine[], opts: { lang: PoLang; filter: PoShopFilter; poNo: string; date: string; dict: Map<string, PoTranslation> }): PoDoc {
  const { lang, filter, dict } = opts, labels = LABELS[lang];
  const tr = (s: string) => translate(s, lang, dict);
  const order: string[] = [];   // shops in the order they come; "no shop" last
  const byShop = new Map<string, PoExportLine[]>();
  for (const l of lines) {
    if (!byShop.has(l.shop)) { byShop.set(l.shop, []); order.push(l.shop); }
    byShop.get(l.shop)!.push(l);
  }
  order.sort((a, b) => Number(a === "") - Number(b === ""));

  const sections: PoDocSection[] = order.map(shop => {
    const byProduct = new Map<number, PoExportLine[]>();
    for (const l of byShop.get(shop)!) byProduct.set(l.productId, [...(byProduct.get(l.productId) ?? []), l]);
    let no = 0, qty = 0;
    const groups = [...byProduct.values()].map(ls => {
      const rows = ls.map(l => { qty += l.orderQty ?? 0; return { option: tr(l.option), qty: l.orderQty ?? 0, unit: tr(l.unit) }; });
      return { no: ++no, productId: ls[0].productId, image: ls[0].image, code: ls[0].sku, name: tr(ls[0].name), rows };
    });
    return { shop, heading: shop === "" ? labels.noShop : shop, isLink: isLink(shop), groups, lineCount: groups.reduce((n, g) => n + g.rows.length, 0), qty };
  });

  const only = sections.length === 1 ? sections[0].heading : null;
  const subtitle = only ?? (filter === ALL_SHOPS ? labels.allShops : filter === LINK_SHOPS ? labels.linkShops : filter === NO_SHOP ? labels.noShop : filter.slice("shop:".length));
  return { lang, labels, subtitle, poNo: opts.poNo, date: showDate(opts.date), sections,
    lineCount: sections.reduce((n, s) => n + s.lineCount, 0), qty: sections.reduce((n, s) => n + s.qty, 0) };
}

/** what to tell the admin before an export (case 24); `scope` = the round's lines of the chosen shop(s), `used` = the lines in the document */
export function buildWarnings(scope: PoExportLine[], used: PoExportLine[], opts: { lang: PoLang; onlyConfirmed: boolean; dict: Map<string, PoTranslation> }): PoWarnings {
  return {
    unconfirmed: opts.onlyConfirmed ? scope.filter(l => !l.confirmed).length : used.filter(l => !l.confirmed).length,
    missing: termsOf(used).filter(t => isMissing(t, opts.lang, opts.dict)),
    noShop: new Set(used.filter(l => l.shop === "").map(l => l.productId)).size,
    noUnit: used.filter(l => l.unit.trim() === "").length,
  };
}

// ─── file name (§9) ──────────────────────────────────────────────────────────

/** without the characters a file name cannot hold (Windows + the slash), blanks as "_" */
const cleanName = (s: string) => [...s].filter(c => c.charCodeAt(0) > 31).join("").replace(/[\\/:*?"<>|]/g, "").trim().replace(/\s+/g, "_").replace(/^[._]+|[._]+$/g, "").slice(0, 40);

/** PO_<PO no>_<shop or ALL>_<TH|EN|CN>.<ext> */
export function poFileName(poNo: string, filter: PoShopFilter, lang: PoLang, ext: "png" | "pdf" | "xlsx"): string {
  const shop = filter === ALL_SHOPS ? "ALL" : filter === LINK_SHOPS ? "LINK" : filter === NO_SHOP ? "NOSHOP" : cleanName(filter.slice("shop:".length)) || "SHOP";
  return `PO_${cleanName(poNo) || "draft"}_${shop}_${lang.toUpperCase()}.${ext}`;
}
