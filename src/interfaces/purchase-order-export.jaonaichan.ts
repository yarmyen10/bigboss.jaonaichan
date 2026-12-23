import type { PoLine } from "./purchase-order.jaonaichan";

/** A line of GET /po/lines as the "PO & Export" tab reads it: the phase 1 fields + the ones phase 2 adds. Until phase 2 is live they are missing: read them as null / false. */
export type PoExportLine = PoLine & {
  /** what the admin typed; null / missing = not filled in */
  orderQty?: number | null;
  confirmed?: boolean;
  confirmedAt?: string | null;
  qtySnapshot?: number | null;
};

export interface PurchaseOrderExportProps {
  /** every line of the round (the page's own filters do not apply here) */
  lines: PoExportLine[];
  roundLabel: string;
  /** the round category id, or "ready" */
  roundKey: string;
}

export type PoLang = "th" | "en" | "cn";

/** one word of the dictionary (theme src/api/po_translations_api.php) */
export interface PoTranslation {
  th: string;
  cn: string;
  en: string;
  /** "" = a seed nobody edited */
  updatedBy: string;
  updatedAt: string;
}

export interface PoTranslationsResponse {
  items: PoTranslation[];
}

export interface PoTranslationsSaveResponse extends PoTranslationsResponse {
  saved: number;
}

/** GET /po/thumbs: product id → the thumbnail as a data URL (products with no picture are left out) */
export interface PoThumbsResponse {
  items: Record<string, string>;
}

/** what the page sends: only the words, no user or time */
export type PoTranslationInput = Pick<PoTranslation, "th" | "cn" | "en">;

/** the shop filter of the PO tab; a named shop is "shop:<name>" so no shop can pass for one of the others */
export type PoShopFilter = string;

export interface PoDocRow {
  option: string;
  qty: number;
  unit: string;
}

export interface PoDocGroup {
  /** running number inside its shop, from 1 */
  no: number;
  productId: number;
  image: string;
  code: string;
  name: string;
  rows: PoDocRow[];
}

export interface PoDocSection {
  /** the shop as stored ("" = none) */
  shop: string;
  /** what is printed: the name, the whole link, or "(ไม่ระบุร้าน)" in the document's language */
  heading: string;
  isLink: boolean;
  groups: PoDocGroup[];
  lineCount: number;
  qty: number;
}

export interface PoDocLabels {
  title: string;
  no: string;
  date: string;
  image: string;
  code: string;
  name: string;
  option: string;
  qty: string;
  unit: string;
  total: string;
  items: string;
  totalQty: string;
  shopTotal: string;
  sign: string;
  allShops: string;
  linkShops: string;
  noShop: string;
  none: string;
}

/** the document, ready to print: every word is already in the document's language */
export interface PoDoc {
  lang: PoLang;
  labels: PoDocLabels;
  /** the shop line under the title */
  subtitle: string;
  poNo: string;
  /** dd/mm/yyyy */
  date: string;
  sections: PoDocSection[];
  lineCount: number;
  qty: number;
}

export interface PoWarnings {
  /** lines of the round that are not confirmed (not in the PO) */
  unconfirmed: number;
  /** words (not in Thai) with no translation in the document's language */
  missing: string[];
  /** products of the document that have no shop */
  noShop: number;
  /** lines of the document with an empty Unit */
  noUnit: number;
}
