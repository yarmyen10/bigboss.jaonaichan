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
  /** always "" for now: products have no unit field */
  unit: string;
  /** pieces in orders whose Bill 1 is paid */
  qty: number;
}

export interface PoLinesResponse extends Pick<ProductOptions, "rounds" | "ready"> {
  /** what the lines are of: a round's category id, "ready", or null when there is no round at all */
  round: number | "ready" | null;
  lines: PoLine[];
  /** distinct shops, without "" */
  shops: string[];
}
