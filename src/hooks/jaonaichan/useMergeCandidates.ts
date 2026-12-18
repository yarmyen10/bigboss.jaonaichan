import { useCallback, useEffect, useRef, useState } from "react";
import type { MergeCustomer } from "../../interfaces/order.jaonaichan";
import { getMergeCandidates } from "../../services/jaonaichan";

// Merge Bills tab data (card #67): the customers that have a pair to merge, filtered by the list's search text.
// Lives in the page (not the tab) so the tab's number is there before the tab is opened.
export function useMergeCandidates(q: string) {
  const [customers, setCustomers] = useState<MergeCustomer[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [tick, setTick] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const mine = ++latest.current;
    setIsLoading(true);
    setLoadError(false);
    getMergeCandidates(q)
      .then(res => {
        if (mine !== latest.current) return; // a newer request is on its way
        if (!Array.isArray(res?.customers) || typeof res.count !== "number") throw new Error("bad merge candidates response"); // apiRequest does not throw on a 4xx/5xx body
        setCustomers(res.customers);
        setCount(res.count);
      })
      .catch(e => {
        if (mine !== latest.current) return;
        if (import.meta.env.DEV) console.error(e);
        setLoadError(true);
      })
      .finally(() => { if (mine === latest.current) setIsLoading(false); });
  }, [q, tick]);

  const reload = useCallback(() => setTick(n => n + 1), []);
  return { customers, count, isLoading, loadError, reload };
}
