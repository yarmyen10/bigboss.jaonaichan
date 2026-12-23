import { useCallback, useEffect, useRef, useState } from "react";
import type { PoLinesResponse } from "../../interfaces/purchase-order.jaonaichan";
import { getPoLines } from "../../services/jaonaichan";

/** The lines of one round. round "" = the server's default (the newest round). `data` keeps the last answer while another round loads, so the round list stays: do not show its lines then. */
export function usePurchaseOrder(round: string) {
  const [data, setData] = useState<PoLinesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const latest = useRef(0);   // a slow answer for the round we just left must not replace the one we are on

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    setIsLoading(true);
    setLoadError(false);
    try {
      const res = await getPoLines(round);
      if (mine !== latest.current) return;
      if (!Array.isArray(res?.lines)) throw new Error("bad purchase order response");   // apiRequest does not throw on a 4xx / 5xx body
      setData(res);
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      if (mine === latest.current) setLoadError(true);
    } finally {
      if (mine === latest.current) setIsLoading(false);
    }
  }, [round]);
  useEffect(() => { void reload(); }, [reload]);

  return { data, isLoading, loadError, reload };
}
