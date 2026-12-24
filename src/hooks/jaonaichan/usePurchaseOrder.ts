import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PoEdit, PoLine, PoLinesResponse, PoScope, PoWriteResponse } from "../../interfaces/purchase-order.jaonaichan";
import { getPoLines, savePoLine, setPoConfirmed } from "../../services/jaonaichan";

const FAILED = "บันทึกไม่สำเร็จ กรุณาลองใหม่";

type LineId = Pick<PoLine, "productId" | "variationId">;
export const lineKey = (l: LineId) => `${l.productId}/${l.variationId}`;

/** The save of one input. "failed" keeps what was typed; it no longer counts once the saved value is not `was` any more (somebody else changed it, Order QTY = QTY filled it). */
export type PoFieldState =
  | { state: "saving"; edit: PoEdit }
  | { state: "saved" }
  | { state: "failed"; text: string; message: string; was: string };

export const fieldText = (l: PoLine, field: keyof PoEdit) => String(l[field] ?? "");

/**
 * The lines of one round and every write on them. round "" = the server's default (the newest round).
 * `data` keeps the last answer while another round loads, so the round list stays: do not show its lines then. Its lines already show an edit that is still being saved.
 */
export function usePurchaseOrder(round: string) {
  const [data, setData] = useState<PoLinesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [fields, setFields] = useState<Record<string, PoFieldState>>({});
  const wanted = useRef(round);
  const latest = useRef(0);   // a slow answer for the round we just left must not replace the one we are on
  const server = useRef<PoLinesResponse | null>(null);   // = data, for the writes that run later than the render that started them
  const writes = useRef(0);   // answered so far
  const queue = useRef(new Map<string, Promise<unknown>>());   // the edits of one line go out one after the other

  const show = useCallback((res: PoLinesResponse) => { server.current = res; setData(res); }, []);

  /** quiet = keep the table (and what is being typed in it) on the screen */
  const reload = useCallback(async (quiet = false) => {
    if (quiet && round !== wanted.current) return;   // asked for by a write of the round we left
    const mine = ++latest.current;
    if (!quiet) setIsLoading(true);
    setLoadError(false);
    try {
      let res, before;
      do {   // a write answered while this was on its way may be newer than what it read: ask again
        before = writes.current;
        res = await getPoLines(round);
        if (mine !== latest.current) return;
      } while (quiet && before !== writes.current);
      if (!Array.isArray(res?.lines)) throw new Error("bad purchase order response");   // apiRequest does not throw on a 4xx / 5xx body
      show(res);
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      if (mine === latest.current && !quiet) setLoadError(true);
    } finally {
      if (mine === latest.current) setIsLoading(false);
    }
  }, [round, show]);
  useEffect(() => { wanted.current = round; void reload(); }, [round, reload]);

  /** Puts the lines a write answered in their place; null = done, else why it was refused (the page then gets the current lines). */
  const settle = useCallback((res: PoWriteResponse): { code: string; message: string } | null => {
    if (!Array.isArray(res?.lines)) {
      void reload(true);
      return { code: res?.code ?? "", message: res?.message || FAILED };
    }
    writes.current++;
    const now = server.current;
    if (now && now.round === res.round) {
      const changed = new Map(res.lines.map(l => [lineKey(l), l]));
      show({ ...now, lines: now.lines.map(l => ({ ...l, ...changed.get(lineKey(l)) })) });
    }
    return null;
  }, [reload, show]);

  const fieldId = useCallback((l: LineId, field: keyof PoEdit) => `${server.current?.round}/${lineKey(l)}/${field}`, []);
  const setFailed = useCallback((l: PoLine, field: keyof PoEdit, text: string, message: string) =>
    setFields(f => ({ ...f, [fieldId(l, field)]: { state: "failed", text, message, was: fieldText(l, field) } })), [fieldId]);
  const clearField = useCallback((l: PoLine, field: keyof PoEdit) => setFields(({ [fieldId(l, field)]: _, ...rest }) => rest), [fieldId]);

  /** Saves one field of a line. `onlyEmpty` = refuse when anything is there already, also when it came after this call. */
  const save = useCallback((line: PoLine, field: keyof PoEdit, value: number | string | null, onlyEmpty = false) => {
    const at = server.current?.round;
    if (at === undefined || at === null) return Promise.resolve(null);
    const id = fieldId(line, field), key = lineKey(line), edit = { [field]: value } as PoEdit;
    const mine: PoFieldState = { state: "saving", edit };
    setFields(f => ({ ...f, [id]: mine }));
    const run = async () => {
      const now = server.current?.round === at ? server.current.lines.find(l => lineKey(l) === key) : undefined;
      let refused;
      try {
        refused = settle(await savePoLine({ round: at, productId: line.productId, variationId: line.variationId, ...edit, was: onlyEmpty ? { orderQty: null } : now ? { [field]: now[field] } : {} }));
      } catch (err) {
        if (import.meta.env.DEV) console.error(err);
        refused = { code: "", message: FAILED };
      }
      setFields(f => f[id] !== mine ? f : { ...f, [id]: refused ? { state: "failed", text: String(value ?? ""), message: refused.message, was: now ? fieldText(now, field) : "" } : { state: "saved" } });
      return refused;
    };
    const done = (queue.current.get(key) ?? Promise.resolve()).then(run);
    queue.current.set(key, done);
    return done;
  }, [fieldId, settle]);

  /** "" = done, else the message */
  const setConfirmed = useCallback(async (action: "confirm" | "unlock", scope: PoScope, checked: PoLine[] = []): Promise<string> => {
    const at = server.current?.round;
    if (at === undefined || at === null) return FAILED;
    try {
      const seen = action === "confirm" ? { seen: Object.fromEntries(checked.map((l): [string, [number | null, string]] => [lineKey(l), [l.orderQty, l.unit]])) } : {};
      return settle(await setPoConfirmed(action, { round: at, ...scope, ...seen }))?.message ?? "";
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      return FAILED;
    }
  }, [settle]);

  const shown = useMemo(() => data && {
    ...data,
    lines: data.lines.map(l => {
      const edits = (["orderQty", "unit"] as const).map(field => fields[`${data.round}/${lineKey(l)}/${field}`]).filter(f => f?.state === "saving").map(f => f.edit);
      return edits.length ? Object.assign({}, l, ...edits) as PoLine : l;
    }),
  }, [data, fields]);

  /** the state of one input, null when nothing happened to it (or a failed save that no longer counts) */
  const field = useCallback((l: PoLine, name: keyof PoEdit): PoFieldState | null => {
    const f = fields[`${data?.round}/${lineKey(l)}/${name}`];
    return !f || (f.state === "failed" && f.was !== fieldText(l, name)) ? null : f;
  }, [data, fields]);

  return { data: shown, isLoading, loadError, reload, field, save, setFailed, clearField, setConfirmed };
}
