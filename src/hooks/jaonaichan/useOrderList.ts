import { useCallback, useEffect, useRef, useState } from "react";
import type { OrderDateType, OrderListRow, OrderSortDir, OrderSortKey, OrderTab, Pagination } from "../../interfaces/order.jaonaichan";
import { getOrderExport, getOrderList, GetOrderListParams } from "../../services/jaonaichan";

export const PER_PAGE_OPTIONS = [10, 25, 50];

/** dd/mm/yyyy (what the date fields show) → yyyy-mm-dd (what the API takes); "" when it is not a real date. */
export function dmyToIso(s: string): string {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return "";
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const real = new Date(y, mo - 1, d);
  if (real.getFullYear() !== y || real.getMonth() !== mo - 1 || real.getDate() !== d) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// Every filter, sort and page lives on the server (GET /orders/list): this hook only holds the controls and re-asks when one changes.
export function useOrderList() {
  const [tab, setTab] = useState<OrderTab>("all");
  const [dateType, setDateType] = useState<OrderDateType>("created");
  const [dateFrom, setDateFrom] = useState(""); // dd/mm/yyyy
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<{ key: OrderSortKey; dir: OrderSortDir }>({ key: "id", dir: "desc" });
  const [perPage, setPerPage] = useState(PER_PAGE_OPTIONS[0]);

  // search box: "general" = Order no. / Member no. / name / phone; the other modes are the old page's batch / lot / status / RTS filters
  const [searchType, setSearchType] = useState<"general" | "batch" | "lot" | "status">("general");
  const [searchValue, setSearchValue] = useState("");
  const [debouncedSearchValue, setDebouncedSearchValue] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [rtsFilter, setRtsFilter] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearchValue(searchValue.trim()), 400);
    return () => clearTimeout(t);
  }, [searchValue]);

  const base: GetOrderListParams = {
    tab,
    q: searchType === "general" ? debouncedSearchValue : "",
    dateType,
    from: dmyToIso(dateFrom),
    to: dmyToIso(dateTo),
    sort: sort.key,
    dir: sort.dir,
    perPage,
    unitPricesId: searchType === "batch" ? debouncedSearchValue : "",
    lotId: searchType === "lot" ? Number(debouncedSearchValue) || 0 : 0,
    statuses: selectedStatuses,
    rts: rtsFilter,
  };

  // the page is only valid for the filters it was chosen under: any other change shows page 1 without a second request
  const filterKey = JSON.stringify(base);
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (p: number) => setPageState({ key: filterKey, page: p });

  const [orders, setOrders] = useState<OrderListRow[]>([]);
  const [counts, setCounts] = useState<Record<OrderTab, number>>({ all: 0, unpaid: 0, paid: 0 });
  const [pagination, setPagination] = useState<Pagination>({ page: 1, per_page: perPage, total: 0, total_pages: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const mine = ++latest.current;
    setIsLoading(true);
    setLoadError(false);
    getOrderList({ ...JSON.parse(filterKey), page })
      .then(res => {
        if (mine !== latest.current) return; // a newer request is on its way
        if (!Array.isArray(res?.data) || !res.counts || !res.pagination) throw new Error("bad order list response"); // apiRequest does not throw on a 4xx/5xx body
        setOrders(res.data);
        setCounts(res.counts);
        setPagination(res.pagination);
      })
      .catch(e => {
        if (mine !== latest.current) return;
        if (import.meta.env.DEV) console.error(e);
        setLoadError(true);
      })
      .finally(() => { if (mine === latest.current) setIsLoading(false); });
  }, [filterKey, page, reloadTick]);

  const reload = useCallback(() => setReloadTick(n => n + 1), []);

  /** Sorting the same column again flips the direction; a new column starts descending (Customer: ascending). */
  const toggleSort = (key: OrderSortKey) =>
    setSort(s => s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "customer" ? "asc" : "desc" });

  const clearDates = () => { setDateFrom(""); setDateTo(""); };

  /** Every page of the current tab + filters + sort as one CSV (server side); returns how many orders it holds. */
  const exportCsv = async (): Promise<number> => {
    const res = await getOrderExport(JSON.parse(filterKey)); // filterKey has no page: the server exports every page anyway
    const url = URL.createObjectURL(new Blob([res.csv], { type: "text/csv;charset=utf-8" })); // the string already starts with the BOM
    const a = document.createElement("a");
    a.href = url;
    a.download = res.filename;
    a.click();
    URL.revokeObjectURL(url);
    return res.count;
  };

  return {
    orders, counts, pagination, isLoading, loadError, reload,
    q: base.q ?? "",   // the debounced general search: the Merge Bills tab filters with the same text
    tab, setTab,
    dateType, setDateType, dateFrom, setDateFrom, dateTo, setDateTo, clearDates,
    sort, toggleSort,
    page, setPage, perPage, setPerPage,
    searchType, setSearchType, searchValue, setSearchValue,
    selectedStatuses, setSelectedStatuses, rtsFilter, setRtsFilter,
    exportCsv,
  };
}
