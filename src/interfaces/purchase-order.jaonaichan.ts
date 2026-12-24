import type { ProductOptions } from "./product.jaonaichan";

/** One product option of the round (theme src/api/po_api.php). */
export interface PoLine {
  productId: number;
  /** 0 = the product has no options */
  variationId: number;
  /** the product's SKU, the same on all its options */
  sku: string;
  name: string;
  /** "-" = no options */
  option: string;
  /** the shop (supplier) exactly as typed in the product form, "" = none; a link when it starts with http(s):// */
  shop: string;
  /** thumbnail, "" = no image */
  image: string;
  /** as entered on this page (≤ 20 characters), "" = none: products have no unit field */
  unit: string;
  /** pieces in orders whose Bill 1 is paid */
  qty: number;
  /** what the admin will order; null = not entered yet, 0 = do not order */
  orderQty: number | null;
  /** locked: unlock it before it can be edited */
  confirmed: boolean;
  /** ISO, UTC */
  confirmedAt: string | null;
  confirmedBy: string | null;
  /** qty when it was confirmed; qty itself goes on */
  qtySnapshot: number | null;
}

/** Paid for, but no longer in the lines (so nobody would order it). Read only. */
export interface PoOrphan extends Pick<PoLine, "productId" | "variationId" | "sku" | "name" | "option" | "qty"> {
  reason: "draft" | "private" | "trash" | "hidden" | "variation_off" | "variation_deleted" | "option_missing";
}

export interface PoLinesResponse extends Pick<ProductOptions, "rounds" | "ready"> {
  /** what the lines are of: a round's category id, "ready", or null when there is no round at all */
  round: number | "ready" | null;
  lines: PoLine[];
  /** distinct shops, without "" */
  shops: string[];
  orphans: PoOrphan[];
}

export type PoRound = number | "ready";

export type PoEdit = Partial<Pick<PoLine, "orderQty" | "unit">>;

/** `was` = the value before the edit: the server refuses when somebody else changed it meanwhile */
export interface PoSaveRequest extends PoEdit {
  round: PoRound;
  productId: number;
  variationId: number;
  was: PoEdit;
}

export type PoScope =
  | { level: "option"; productId: number; variationId: number }
  | { level: "product"; productId: number }
  | { level: "shop"; shop: string };

/** `seen` = "product/variation" → what the admin checked before confirming */
export type PoConfirmRequest = PoScope & { round: PoRound; seen?: Record<string, [number | null, string]> };

/** A refusal is WordPress's error body, not a thrown error: no `lines`. */
export interface PoWriteResponse {
  round?: PoRound;
  /** the lines of the scope as they are now; a PATCH leaves qty out */
  lines?: (Omit<PoLine, "qty"> & { qty?: number })[];
  code?: string;
  message?: string;
}
