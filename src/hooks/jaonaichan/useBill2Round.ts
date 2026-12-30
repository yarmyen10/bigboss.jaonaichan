import { useCallback, useEffect, useRef, useState } from "react";
import { feesPaid, type Bill2Action, type Bill2AfterLines, type Bill2Cells, type Bill2Field, type Bill2Line, type Bill2Order, type Bill2Refusal, type Bill2Request, type Bill2Result, type Bill2Reward, type Bill2Row, type Bill2Split, type Bill2State } from "../../interfaces/bill2.jaonaichan";
import { getBill2Round, postAfterRefund, sendBill2 } from "../../services/jaonaichan";

export const REQUIRED: Bill2Field[] = ["china", "import"];
export const FIELDS: Bill2Field[] = [...REQUIRED, "extraItems", "extraShipping"];
const LOCAL = "local";
export const cellId = (key: string, field: Bill2Field) => `${key}/${field}`;

const FAILED: Bill2Refusal = { code: "failed", message: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" };
const isWhole = (text: string) => /^\d{0,6}$/.test(text);
const toNumber = (text: string, empty: number | null) => (text === "" ? empty : Number(text));

type Edits = Record<string, string>;
type Lines = Record<string, Bill2Split | null>;
type Rewards = Record<number, Bill2Reward[]>;

/** A customer's line of a row, as it is split now, with what was refunded or held back after it was paid, on the bill `order`; no / paidAt = of the order it was bought in, byHand = the admin set it, saved or not. */
export type RowLine = Bill2Line & { order: Bill2Order; no: string; paidAt: string; locked: boolean; byHand: boolean };

/**
 * One round: what the server has, what the admin typed on top of it (edits: only the fields that differ, as text), and what the bills come to with both.
 * The bills are always the server's answer: after an edit it is asked again (preview), nothing is worked out here. "" = the newest round.
 */
export function useBill2Round(round: string) {
  const [data, setData] = useState<Bill2State | null>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [lines, setLines] = useState<Lines>({});   // order item id → how the admin split it, null = back to automatic
  const [rewards, setRewards] = useState<Rewards>({});   // order id → all it gets, only the orders that differ from what is saved
  const [preview, setPreview] = useState<{ edits: Edits; lines: Lines; rewards: Rewards; state: Bill2State | null } | null>(null);   // the answer for exactly these edits; state null = it failed
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const latest = useRef(0);   // a slow answer for another round must not replace this one
  const asked = useRef(0);   // nor a slow preview a newer one
  const timer = useRef(0);

  const load = useCallback(async () => {
    const n = ++latest.current;
    setIsLoading(true);
    setLoadError(false);
    let res: Bill2State | Bill2Refusal | null = null;
    try {
      res = await getBill2Round(round);
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
    }
    if (n !== latest.current) return;
    if (res && "rows" in res) {
      setData(res);
      setEdits({});
      setLines({});
      setRewards({});
      setPreview(null);
    } else setLoadError(true);
    setIsLoading(false);
  }, [round]);
  useEffect(() => { void load(); }, [load]);

  const dirty = Object.keys(edits).length > 0 || Object.keys(lines).length > 0 || Object.keys(rewards).length > 0;
  const answered = preview?.edits === edits && preview.lines === lines && preview.rewards === rewards;
  const fresh = dirty ? (answered ? preview.state : null) : data;
  const shown = fresh ?? preview?.state ?? data;   // while it is being worked out: the last bills
  const allRows = (state: Bill2State | null) => (state ? [...state.rows, ...state.carryRows] : []);

  /** The saved value; an order that was paid since the page was loaded can bring a row the page did not have. */
  const saved = (row: Bill2Row, field: Bill2Field) => String((allRows(data).find(r => r.key === row.key) ?? row)[field] ?? "");
  const text = (row: Bill2Row, field: Bill2Field) => edits[cellId(row.key, field)] ?? saved(row, field);
  const local = edits[LOCAL] ?? String(data?.localShipping ?? "");

  const put = (values: [id: string, value: string, was: string][]) => setEdits(old => {
    const next = { ...old };
    for (const [id, value, was] of values) if (value === was) delete next[id]; else next[id] = value;
    return next;
  });
  const setLocal = (value: string) => put([[LOCAL, value.trim(), String(data?.localShipping ?? "")]]);
  const setCells = (cells: [Bill2Row, Bill2Field, string][]) => put(cells.map(([row, field, value]) => [cellId(row.key, field), value.trim(), saved(row, field)]));

  const rowLines = new Map<string, RowLine[]>();
  for (const order of shown?.orders ?? []) for (const line of order.lines) {
    if (line.key === null) continue;
    const list = rowLines.get(line.key) ?? [];
    if (!list.length) rowLines.set(line.key, list);
    const locked = order.locked || !!line.locked, set = locked ? undefined : lines[line.itemId];   // of held pieces one part can be on a paid bill, the rest still open
    const { refund = 0, hold = 0 } = line.after ?? {};
    const after = refund + hold ? { ship: line.ship - refund - hold, hold: line.hold + hold, refund: line.refund + refund, reason: refund ? line.after!.reason : line.reason } : undefined;
    list.push({ ...line, ...set, ...after, order, no: line.no ?? order.no, paidAt: line.paidAt ?? order.paidAt, locked, byHand: !locked && (set === undefined ? line.edited || line.stale : set !== null) });
  }
  // who keeps a piece longest comes first, as the server gives them out: a bill the customer has seen, then the time Bill 1 was paid
  for (const list of rowLines.values()) list.sort((a, b) => Number(a.order.state === "new") - Number(b.order.state === "new") || a.paidAt.localeCompare(b.paidAt) || a.order.id - b.order.id);
  const linesOf = (row: Bill2Row) => rowLines.get(row.key) ?? [];
  const ships = (row: Bill2Row) => linesOf(row).some(l => l.ship > feesPaid(l, "ship"));   // something to pay fees on
  const split = (values: [itemId: number, value: Bill2Split][]) => setLines(old => ({ ...old, ...Object.fromEntries(values) }));
  /** Takes what was set by hand off these rows, so the Purchase Order decides again; what was never saved is just forgotten. */
  const unsplit = (rows: Bill2Row[]) => {
    const saved = new Set((data?.orders ?? []).flatMap(o => o.lines).filter(l => l.edited || l.stale).map(l => l.itemId));
    const ids = rows.flatMap(linesOf).filter(l => !l.locked).map(l => l.itemId);   // a locked line can be open in the other tab, under the same item
    setLines(old => {
      const next = { ...old };
      for (const id of ids) if (saved.has(id)) next[id] = null; else delete next[id];
      return next;
    });
  };

  const rewardsOf = (order: Bill2Order) => (order.canReward ? rewards[order.id] : undefined) ?? order.rewards ?? [];
  const reward = (order: Bill2Order, list: Bill2Reward[]) => setRewards(old => {
    const next = { ...old, [order.id]: list }, was = data?.orders.find(o => o.id === order.id && o.extra === null)?.rewards ?? [];
    if (JSON.stringify(list) === JSON.stringify(was)) delete next[order.id];
    return next;
  });

  const localBad = !isWhole(local);
  const invalid = localBad || Object.values(edits).some(v => !isWhole(v));
  const missing = allRows(shown).filter(ships).flatMap(row => REQUIRED.filter(f => text(row, f) === "").map(field => ({ row, field })));

  const body = (): Bill2Request | null => data?.round == null || !shown ? null : {
    round: data.round,
    version: data.version,
    localShipping: toNumber(local, null),
    rows: Object.fromEntries(allRows(shown).map(row => [row.key, Object.fromEntries(FIELDS.map(f => [f, toNumber(text(row, f), REQUIRED.includes(f) ? null : 0)])) as Bill2Cells])),
    lines,
    rewards: Object.fromEntries(shown.orders.filter(o => o.canReward && rewards[o.id]).map(o => [o.id, rewards[o.id]])),   // one that was paid meanwhile would make the server refuse everything
  };

  const ask = async (action: Bill2Action, request: Bill2Request | null): Promise<Bill2Result | Bill2Refusal> => {
    if (!request) return FAILED;
    try {
      return await sendBill2(action, request);
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      return FAILED;
    }
  };

  /** The bills as they are at this moment, or null when the server could not say. */
  const calculate = async (): Promise<Bill2State | null> => {
    clearTimeout(timer.current);   // the one still waiting would ask for the same and make this answer an old one
    const n = latest.current, p = ++asked.current;
    const res = await ask("preview", body());
    if (n !== latest.current || p !== asked.current) return null;
    const state = "rows" in res ? res : null;
    setPreview({ edits, lines, rewards, state });
    return state;
  };
  const run = useRef(calculate);
  useEffect(() => { run.current = calculate; });
  useEffect(() => {
    if (!dirty || invalid) return;
    timer.current = window.setTimeout(() => void run.current(), 500);
    return () => clearTimeout(timer.current);
  }, [edits, lines, rewards, dirty, invalid]);

  /** draft and publish send what is typed, recall does not (what is typed stays) */
  const write = async (action: "draft" | "publish" | "recall", order?: Bill2Order): Promise<Bill2Result | Bill2Refusal> => {
    setIsSaving(true);
    const n = ++latest.current;
    const res = await ask(action, action === "recall" && data?.round != null ? { round: data.round, version: data.version, orderId: order?.id, extra: order?.extra ?? undefined } : body());
    if (n === latest.current && "rows" in res) {
      setData(res);
      setPreview(null);
      setEdits(old => (action === "recall" ? { ...old } : {}));   // a new object: the bills of what is typed have to be asked again
      if (action !== "recall") {
        setLines({});
        setRewards({});
      }
    } else if (n === latest.current && "code" in res && res.code === "reward_locked") setRewards(old => ({ ...old }));   // asks for the bills again: they say which order it is, and the next try leaves it out
    setIsSaving(false);
    return res;
  };

  /** Refunds or holds back pieces of paid bills, order by order and at once; what is typed stays. Says what went wrong, "" = nothing. */
  const refund = async (changes: { order: Bill2Order; lines: Bill2AfterLines }[]): Promise<string> => {
    if (data?.round == null) return FAILED.message;
    setIsSaving(true);
    const n = ++latest.current;
    const wrong: string[] = [];
    for (const { order, lines } of changes) {
      const res = await postAfterRefund(order.id, lines).catch(() => null);
      if (!res?.success) wrong.push(`${order.no}: ${res?.message ?? "ไม่ทราบผล กรุณาตรวจค่าล่าสุดก่อนลองใหม่"}`);
    }
    const res = await getBill2Round(String(data.round)).catch(() => null);
    if (n === latest.current && res && "rows" in res) {
      setData({ ...res, version: data.version });   // the old one: when another admin saved meanwhile, the next save here has to be refused
      setPreview(null);
      setEdits(old => ({ ...old }));
    } else if (n === latest.current) wrong.push("โหลดค่าล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้า");
    setIsSaving(false);
    return wrong.join(" · ");
  };

  return {
    data, shown, isLoading, loadError, isSaving, reload: load,
    text, local, setLocal, setCells, linesOf, ships, split, unsplit, rewardsOf, reward, localBad, isWhole, invalid, missing, dirty,
    calculating: dirty && !invalid && !answered,
    calcFailed: dirty && answered && preview.state === null,
    calculate, write, refund,
  };
}
