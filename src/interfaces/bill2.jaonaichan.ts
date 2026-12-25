// The Thai bill of a pre-order round (theme src/api/bill2_api.php). Every amount is worked out by the server.

export type Bill2Field = "china" | "import" | "extraItems" | "extraShipping";

/** What is entered for ONE piece, whole baht. null = left empty; the server takes that for china / import only, and refuses to publish it. */
export type Bill2Cells = Record<Bill2Field, number | null>;

/** Product + its price in the China bill: options of the same price share a row. */
export interface Bill2Row extends Bill2Cells {
  /** "product id:price in satang" */
  key: string;
  sku: string;
  name: string;
  /** thumbnail, "" = no image */
  image: string;
  price: number;
  /** named only when the product has more than one price */
  options: string[];
  /** pieces in orders whose Bill 1 is paid */
  qty: number;
  defaults: { china: number; import: number };
}

/** Line totals (per piece × qty); goods = what Bill 1 took for the line. */
export interface Bill2Line extends Record<Bill2Field, number> {
  itemId: number;
  name: string;
  option: string;
  image: string;
  qty: number;
  goods: number;
}

export interface Bill2Order extends Record<Bill2Field, number> {
  id: number;
  no: string;
  memberNo: number;
  name: string;
  /** new = the customer does not see it · edited = sees the amount from before the edit · verify = slip sent */
  state: "new" | "edited" | "published" | "verify" | "paid";
  /** why publishing leaves it alone, null = it does not */
  block: string | null;
  canRecall: boolean;
  amount: number;
  /** what the customer sees now, null = nothing */
  customerAmount: number | null;
  lines: Bill2Line[];
  goods: number;
  localShipping: number;
  /** Edit Bill's "ปรับยอดอื่นๆ", part of the amount */
  adjustment: number;
  adjustmentReason: string;
}

export interface Bill2State {
  rounds: { id: number; name: string }[];
  round: number | null;
  /** sent back with every write: the server refuses when another admin wrote in between */
  version: number;
  /** ISO, UTC; null = never saved */
  savedAt: string | null;
  localShipping: number;
  rows: Bill2Row[];
  orders: Bill2Order[];
  /** orders of the round whose Bill 1 is not paid: not counted, not billed */
  unpaidBill1: number;
}

export type Bill2Action = "preview" | "draft" | "publish" | "recall";

export interface Bill2Request {
  round: number;
  version: number;
  /** null = the default */
  localShipping?: number | null;
  rows?: Record<string, Bill2Cells>;
  /** recall: only this order */
  orderId?: number;
}

/** publish and recall say how many they did and which they could not */
export type Bill2Result = Bill2State & { done?: number; skipped?: { id: number; no: string; reason: string }[] };

/** A refusal is WordPress's error body, not a thrown error: no `rows`. */
export interface Bill2Refusal {
  code: string;
  message: string;
}
