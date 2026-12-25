import { useCallback, useEffect, useRef, useState } from "react";
import type { Bill2Action, Bill2Cells, Bill2Field, Bill2Refusal, Bill2Request, Bill2Result, Bill2Row, Bill2State } from "../../interfaces/bill2.jaonaichan";
import { getBill2Round, sendBill2 } from "../../services/jaonaichan";

export const REQUIRED: Bill2Field[] = ["china", "import"];
export const FIELDS: Bill2Field[] = [...REQUIRED, "extraItems", "extraShipping"];
const LOCAL = "local";
export const cellId = (key: string, field: Bill2Field) => `${key}/${field}`;

const FAILED: Bill2Refusal = { code: "failed", message: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" };
const isWhole = (text: string) => /^\d{0,6}$/.test(text);
const toNumber = (text: string, empty: number | null) => (text === "" ? empty : Number(text));

type Edits = Record<string, string>;

/**
 * One round: what the server has, what the admin typed on top of it (edits: only the fields that differ, as text), and what the bills come to with both.
 * The bills are always the server's answer: after an edit it is asked again (preview), nothing is worked out here. "" = the newest round.
 */
export function useBill2Round(round: string) {
  const [data, setData] = useState<Bill2State | null>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [preview, setPreview] = useState<{ edits: Edits; state: Bill2State | null } | null>(null);   // the answer for exactly these edits; state null = it failed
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
      setPreview(null);
    } else setLoadError(true);
    setIsLoading(false);
  }, [round]);
  useEffect(() => { void load(); }, [load]);

  const dirty = Object.keys(edits).length > 0;
  const fresh = dirty ? (preview?.edits === edits ? preview.state : null) : data;
  const shown = fresh ?? preview?.state ?? data;   // while it is being worked out: the last bills

  /** The saved value; an order that was paid since the page was loaded can bring a row the page did not have. */
  const saved = (row: Bill2Row, field: Bill2Field) => String((data?.rows.find(r => r.key === row.key) ?? row)[field] ?? "");
  const text = (row: Bill2Row, field: Bill2Field) => edits[cellId(row.key, field)] ?? saved(row, field);
  const local = edits[LOCAL] ?? String(data?.localShipping ?? "");

  const put = (values: [id: string, value: string, was: string][]) => setEdits(old => {
    const next = { ...old };
    for (const [id, value, was] of values) if (value === was) delete next[id]; else next[id] = value;
    return next;
  });
  const setLocal = (value: string) => put([[LOCAL, value.trim(), String(data?.localShipping ?? "")]]);
  const setCells = (cells: [Bill2Row, Bill2Field, string][]) => put(cells.map(([row, field, value]) => [cellId(row.key, field), value.trim(), saved(row, field)]));

  const localBad = !isWhole(local);
  const invalid = localBad || Object.values(edits).some(v => !isWhole(v));
  const missing = (shown?.rows ?? []).flatMap(row => REQUIRED.filter(f => text(row, f) === "").map(field => ({ row, field })));

  const body = (): Bill2Request | null => data?.round == null || !shown ? null : {
    round: data.round,
    version: data.version,
    localShipping: toNumber(local, null),
    rows: Object.fromEntries(shown.rows.map(row => [row.key, Object.fromEntries(FIELDS.map(f => [f, toNumber(text(row, f), REQUIRED.includes(f) ? null : 0)])) as Bill2Cells])),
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
    setPreview({ edits, state });
    return state;
  };
  const run = useRef(calculate);
  useEffect(() => { run.current = calculate; });
  useEffect(() => {
    if (!dirty || invalid) return;
    timer.current = window.setTimeout(() => void run.current(), 500);
    return () => clearTimeout(timer.current);
  }, [edits, dirty, invalid]);

  /** draft and publish send what is typed, recall does not (what is typed stays) */
  const write = async (action: "draft" | "publish" | "recall", orderId?: number): Promise<Bill2Result | Bill2Refusal> => {
    setIsSaving(true);
    const n = ++latest.current;
    const res = await ask(action, action === "recall" && data?.round != null ? { round: data.round, version: data.version, orderId } : body());
    if (n === latest.current && "rows" in res) {
      setData(res);
      setPreview(null);
      setEdits(old => (action === "recall" ? { ...old } : {}));   // a new object: the bills of what is typed have to be asked again
    }
    setIsSaving(false);
    return res;
  };

  return {
    data, shown, isLoading, loadError, isSaving, reload: load,
    text, local, setLocal, setCells, localBad, isWhole, invalid, missing, dirty,
    calculating: dirty && !invalid && preview?.edits !== edits,
    calcFailed: dirty && preview?.edits === edits && preview.state === null,
    calculate, write,
  };
}
