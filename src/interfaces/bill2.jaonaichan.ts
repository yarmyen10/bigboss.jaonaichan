// The Thai bill of a pre-order round (theme src/api/bill2_api.php). Every amount is worked out by the server.

export type Bill2Field = "china" | "import" | "extraItems" | "extraShipping";

/** What is entered for ONE piece, whole baht. null = left empty; the server takes that for china / import only, and refuses to publish it. */
export type Bill2Cells = Record<Bill2Field, number | null>;

/** Every ordered piece is in one of them; ship + hold + refund = qty. */
export type Bill2Part = "ship" | "hold" | "refund";

/** Why pieces are refunded; the customer reads it. Codes of the server (theme bill2_api.php REASONS). */
export const BILL2_REASONS = { out: "สินค้าหมด", damaged: "สินค้าเสียหาย", short: "ร้านส่งไม่ครบ" };
export type Bill2Reason = keyof typeof BILL2_REASONS;

/** Pieces of a part whose fees the customer paid in the round he bought them in (held back since): they go first, into what ships, then what is refunded (theme Bill2_Carry::fees_paid) */
export const feesPaid = (line: Record<Bill2Part, number> & { paid?: number }, part: Bill2Part) =>
  Math.max(0, Math.min(line[part], (line.paid ?? 0) - { ship: 0, refund: line.ship, hold: line.ship + line.refund }[part]));

/** One order item split by hand. reason "" = nothing is refunded */
export interface Bill2Split extends Record<Bill2Part, number> {
  reason: Bill2Reason | "";
}

/** Given to one customer on this bill; the customer reads the reason. freeShipping = no Thai shipping and no Extra Shipping on the whole bill, amount 0. gift = reason is its name, amount 0. */
export interface Bill2Reward {
  type: "gift" | "discount" | "freeShipping";
  /** whole baht */
  amount: number;
  reason: string;
  /** only of a gift: pieces */
  qty?: number;
}

/** A gift on a bill: its own, or (from = that round, "25") one an earlier order could not send. */
export interface Bill2Gift {
  reason: string;
  qty: number;
  /** "" = given on this bill */
  from: string;
  /** this bill ships nothing: the gift goes with the customer's next bill that does */
  later: boolean;
}

/** Product + its price in the China bill: options of the same price share a row. */
export interface Bill2Row extends Bill2Cells, Record<Bill2Part, number> {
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
  /** options a confirmed Purchase Order got too few of. over = pieces neither bought nor refunded: the admin split them so */
  po: { option: string; got: number; short: number; over: number }[];
  /** only on carryRows: the rounds ("25") the pieces were held back in */
  from?: string[];
}

/** Line totals (per piece × ship, less the pieces of feesPaid); goods = what Bill 1 took for the line, all pieces. */
export interface Bill2Line extends Record<Bill2Field, number>, Bill2Split {
  itemId: number;
  /** the row it is entered in, null = a product of no row */
  key: string | null;
  refundAmount: number;
  /** split by hand, not by the Purchase Order */
  edited: boolean;
  /** the quantity was edited after it was split */
  stale: boolean;
  name: string;
  option: string;
  image: string;
  qty: number;
  goods: number;
  /** only pieces an earlier round ("25") held back, the rest of this block with it. They can be on the Bill 2 of the customer's order in this round, which did not sell them. */
  from?: string;
  /** the order they were bought in */
  no?: string;
  /** when its Bill 1 was paid: ISO, UTC. Only while the line can change. */
  paidAt?: string;
  /** nothing here changes this line any more */
  locked?: boolean;
  /** only with from: pieces that were held back after their bill was paid, see feesPaid. Absent = none */
  paid?: number;
  /** only with paid, while the line can change: baht back for one of them, price and fees */
  each?: number;
  /** pieces refunded or held back after the bill was paid, in none of the numbers above: each = baht back per refunded piece, max = the most that can be refunded and held in all, together. null = none and none possible, absent on an older server */
  after?: { refund: number; hold: number; reason: Bill2Reason | ""; each: number; max: number } | null;
}

/** POST /orders/{id}/after-refund, by order item: refund / hold = pieces in all (0 = undo), seen / seenHold = what the page showed; the server refuses when it is not that any more */
export type Bill2AfterLines = Record<number, { refund: number; seen: number; hold: number; seenHold: number; reason: Bill2Reason | "" }>;

export interface Bill2Order extends Record<Bill2Field, number> {
  /** with `extra` it names the bill: one order can have several */
  id: number;
  /** null = the order's own Bill 2 (it can carry pieces an earlier round held back, see Bill2Line.from) · else a bill of only such pieces, issued on the order they were bought in: its number, 0 = not issued yet */
  extra: number | null;
  /** only with extra: the round ("25") the pieces were held back in */
  from?: string;
  no: string;
  memberNo: number;
  name: string;
  /** when Bill 1 was paid: ISO, UTC */
  paidAt: string;
  /** new = the customer does not see it · edited = sees the amount from before the edit · verify = slip sent · packed = nothing to pay, and packing has begun · waiting = held pieces that have not arrived: no bill */
  state: "new" | "edited" | "published" | "verify" | "paid" | "packed" | "waiting";
  /** nothing here changes this bill any more */
  locked: boolean;
  /** why publishing leaves it alone, null = it does not */
  block: string | null;
  canRecall: boolean;
  /** below 0 = the shop owes it to the customer */
  amount: number;
  refundAmount: number;
  /** its pieces can still be refunded or held back although it is paid, or that undone: not sent yet */
  canRefund?: boolean;
  /** what the shop owes for pieces refunded after it was paid, not in amount */
  afterAmount?: number;
  /** what of both, amount below 0 and afterAmount, was transferred to the customer already (absent on an older server) */
  returned?: number;
  /** what the customer sees now, null = nothing */
  customerAmount: number | null;
  lines: Bill2Line[];
  goods: number;
  localShipping: number;
  /** Edit Bill's "ปรับยอดอื่นๆ", part of the amount */
  adjustment: number;
  adjustmentReason: string;
  /** absent on an older server */
  rewards?: Bill2Reward[];
  /** the discounts of rewards, already taken off amount */
  discount?: number;
  /** absent on an older server, which refuses gifts */
  gifts?: Bill2Gift[];
  /** false = the bill can no longer change, or is an extra bill: the server refuses rewards for it */
  canReward?: boolean;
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
  /** pieces earlier rounds held back; keys start with "c", entered and sent like the others */
  carryRows: Bill2Row[];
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
  /** by order item, what was split by hand since the last save, null = back to automatic; draft and publish are refused without it */
  lines?: Record<string, Bill2Split | null>;
  /** by order id: everything it gets, [] = nothing; an order left out keeps what is saved */
  rewards?: Record<number, Bill2Reward[]>;
  /** recall: only this order, extra = that extra bill of it */
  orderId?: number;
  extra?: number;
}

/** publish and recall say how many they did and which they could not */
export type Bill2Result = Bill2State & { done?: number; skipped?: { id: number; extra: number | null; no: string; reason: string }[] };

/** A refusal is WordPress's error body, not a thrown error: no `rows`. */
export interface Bill2Refusal {
  code: string;
  message: string;
}
