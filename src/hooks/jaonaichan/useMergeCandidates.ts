import { useCallback, useEffect, useRef, useState } from "react";
import type { MergeCustomer, MergeHistoryOrder, OrderRefundRow } from "../../interfaces/order.jaonaichan";
import { getMergeCandidates, getMergeHistory, getRefunds, type MergeFilter } from "../../services/jaonaichan";

// One search/date-driven read of a Merge Bills (or refund) list. A newer search (or reload) wins: the late answer of an older one is dropped.
// enabled = false: nothing is asked; switching it on asks again.
function useMergeQuery<R>(fetcher: (f: MergeFilter) => Promise<R>, isValid: (res: R) => boolean, f: MergeFilter, enabled: boolean) {
  const [data, setData] = useState<R | null>(null);
  const [isLoading, setIsLoading] = useState(enabled);
  const [loadError, setLoadError] = useState(false);
  const [tick, setTick] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const mine = ++latest.current;
    setIsLoading(true);
    setLoadError(false);
    fetcher(f)
      .then(res => {
        if (mine !== latest.current) return; // a newer request is on its way
        if (!isValid(res)) throw new Error("bad merge list response"); // apiRequest does not throw on a 4xx/5xx body
        setData(res);
      })
      .catch(e => {
        if (mine !== latest.current) return;
        if (import.meta.env.DEV) console.error(e);
        setLoadError(true);
      })
      .finally(() => { if (mine === latest.current) setIsLoading(false); });
  }, [f.q, f.dateType, f.from, f.to, tick, enabled]); // eslint-disable-line react-hooks/exhaustive-deps -- fetcher / isValid are module-level functions

  const reload = useCallback(() => setTick(n => n + 1), []);
  return { data, isLoading: isLoading || (enabled && !data && !loadError), loadError, reload };   // no answer yet counts as loading, also in the render before the effect runs
}

// Merge Bills tab data (card #67): the customers that have a pair to merge, filtered by the list's search text and date range.
// Lives in the page (not the tab) so the tab's number is there before the tab is opened.
export function useMergeCandidates(f: MergeFilter) {
  const { data, ...rest } = useMergeQuery(getMergeCandidates, res => Array.isArray(res?.customers) && typeof res.count === "number", f, true);
  return { customers: (data?.customers ?? []) as MergeCustomer[], count: data?.count ?? null, ...rest };
}

// รวมแล้ว (round 4): the merges still in force. Asked only while the Merge Bills tab is open.
export function useMergeHistory(f: MergeFilter, enabled: boolean) {
  const { data, ...rest } = useMergeQuery(getMergeHistory, res => Array.isArray(res?.orders) && typeof res.count === "number", f, enabled);
  return { orders: (data?.orders ?? []) as MergeHistoryOrder[], count: data?.count ?? null, ...rest };
}

// รอคืนเงิน (card #89): always loaded, the tab's number is the refunds not transferred yet. items = null until the first answer.
export function useRefunds(f: MergeFilter) {
  const { data, ...rest } = useMergeQuery(getRefunds, res => Array.isArray(res?.items), f, true);
  return { items: (data?.items ?? null) as OrderRefundRow[] | null, ...rest };
}
