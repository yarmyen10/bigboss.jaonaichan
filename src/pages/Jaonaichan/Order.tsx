import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import PageHeader from "../../components/common/PageHeader";
import PageMeta from "../../components/common/PageMeta";
import DataTableOne, { ColumnDef } from "../../components/tables/DataTable/DataTableOne";
import { Order as OrderIF, OrderItemProduct, OrderListRow as OrderListRowIF, OrderTab } from "../../interfaces/order.jaonaichan"
import Badge from "../../components/ui/badge/Badge";
import { getOrder } from "../../services/jaonaichan";
import { STATUS_MANAGE_ACTIONS } from "../../config/manageOrders.jaonaichan";
import { STATUS_DISPLAY_GROUPS, STATUS_FILTER_OPTIONS, updateStatusGroups } from "../../config/orderStatus.jaonaichan";
import OrderListTable, { statusInput, typeLabel } from "../../components/jaonaichan/OrderListTable";
import OrderListCards from "../../components/jaonaichan/OrderListCards";
import OrderMobileToolbar from "../../components/jaonaichan/OrderMobileToolbar";
import OrderBillDialog, { OrderBillAction, OrderBillTarget } from "../../components/jaonaichan/OrderBillDialog";
import { getOrderStatusDisplay } from "../../config/orderStatus.jaonaichan";
import { formatOrderNo } from "../../utils/orderNo";
import DateField from "../../components/jaonaichan/DateField";
import SmartSearchInput from "../../components/jaonaichan/SmartSearchInput";
import { BoxIcon, DownloadIcon, PencilIcon, TrashBinIcon } from "../../icons";
import Button from "../../components/ui/button/Button";
import Select from "../../components/form/Select";
import Label from "../../components/form/Label";

import { Modal } from "../../components/ui/modal";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import Toast from "../../components/ui/toast/Toast";
import { useModal } from "../../hooks/useModal";
import { useMinWidth } from "../../hooks/useMinWidth";

import Checkbox from "../../components/form/input/Checkbox";
import { useSpinner } from "../../hooks/useSpinner";
import PageSpinner from "../../components/common/PageSpinner";
import ComponentTabCard from "../../components/common/ComponentTabCard";
import ProductDetailsCard from "../../components/jaonaichan/ProductDetailsCard";
import OrderDetails from "../../components/jaonaichan/OrderDetails";
import BottomSheet from "../../components/ui/bottom-sheet/BottomSheet";
import { dmyToIso, PER_PAGE_OPTIONS, useOrderList } from "../../hooks/jaonaichan/useOrderList";
import { useMergeCandidates, useMergeHistory } from "../../hooks/jaonaichan/useMergeCandidates";
import MergeBillsTab from "../../components/jaonaichan/MergeBillsTab";
import UnmergeDialog, { UnmergeTarget } from "../../components/jaonaichan/UnmergeDialog";
import RefundDoneDialog, { RefundTarget } from "../../components/jaonaichan/RefundDoneDialog";
import { useManageProducts } from "../../hooks/jaonaichan/useManageProducts";
import { useOrderModals } from "../../hooks/jaonaichan/useOrderModals";
import BillPreviewTable from "../../components/jaonaichan/BillPreviewTable";

const TABS: { value: OrderTab; label: string }[] = [
  { value: "all", label: "All Orders" },
  { value: "unpaid", label: "Unpaid" },
  { value: "paid", label: "Paid" },
];

const DATE_TYPES = [
  { value: "created", label: "วันที่สั่งซื้อ" },
  { value: "paid", label: "วันที่จ่าย" },
  { value: "cancelled", label: "วันที่ยกเลิก" },
];

const BULK_BTN = "flex size-10 items-center justify-center rounded-lg border bg-white shadow-sm transition-colors dark:bg-gray-800";

const renderFeeInput = (
  value: string,
  setValue: React.Dispatch<React.SetStateAction<Record<number, string>>>,
  rowId: number,
  setSelectedProductId: React.Dispatch<React.SetStateAction<number | null>>
) => (
  <div
    className="relative w-full min-w-[150px]"
    onClick={(e) => e.stopPropagation()}
  >
    <span className="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3 py-2.5 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
      ฿
    </span>
    <input
      type="text"
      inputMode="decimal"
      placeholder="0.00"
      value={value}
      onFocus={() => setSelectedProductId(rowId)}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d.]/g, "");
        const parts = raw.split(".");
        const next = parts.length > 1
          ? `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}`
          : raw;
        setValue((prev) => {
          if (next === "") {
            const { [rowId]: _removed, ...rest } = prev;
            return rest;
          }
          return { ...prev, [rowId]: next };
        });
      }}
      className="h-10 w-full rounded-lg border border-gray-300 bg-transparent pl-10 pr-3 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
    />
  </div>
);

const getManageOrderColumns = (
  unitPrices: Record<number, string>,
  setUnitPrices: React.Dispatch<React.SetStateAction<Record<number, string>>>,
  chinaShippingPrices: Record<number, string>,
  setChinaShippingPrices: React.Dispatch<React.SetStateAction<Record<number, string>>>,
  importFeePrices: Record<number, string>,
  setImportFeePrices: React.Dispatch<React.SetStateAction<Record<number, string>>>,
  setSelectedProductId: React.Dispatch<React.SetStateAction<number | null>>
): ColumnDef<OrderItemProduct>[] => [
    {
      key: "name",
      label: "Product",
      sortable: true,
      render: (val, row) => (
        <div className="flex items-center gap-3">
          <img
            src={row.image?.thumbnail ?? row.image?.medium ?? ""}
            alt={row.name}
            className="h-10 w-10 shrink-0 rounded object-cover bg-gray-100 dark:bg-gray-800"
          />
          <div className="min-w-0">
            <p className="text-sm font-medium text-black dark:text-white truncate">{val as string}</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">{row.sku}</p>
          </div>
        </div>
      ),
    },
    {
      key: "price",
      label: "Price",
      sortable: true,
      render: (val) => (
        <span className="font-semibold text-black dark:text-white">
          ฿{Number(val).toLocaleString()}
        </span>
      ),
    },
    {
      key: "stock",
      label: "Stock",
      sortable: true,
      render: (val, row) => (
        val !== null
          ? <span className="text-sm text-gray-700 dark:text-gray-300">{val as number}</span>
          : <Badge variant="light" color="light">{row.stock_status}</Badge>
      ),
    },
    {
      key: "unit_price",
      label: "Unit Price",
      width: "150px",
      noExport: true,
      render: (_val, row) => renderFeeInput(unitPrices[row.id] ?? "", setUnitPrices, row.id, setSelectedProductId),
    },
    {
      key: "china_shipping",
      label: "China Shipping (Total)",
      width: "150px",
      noExport: true,
      render: (_val, row) => renderFeeInput(chinaShippingPrices[row.id] ?? "", setChinaShippingPrices, row.id, setSelectedProductId),
    },
    {
      key: "import_fee",
      label: "Import Fee (Total)",
      width: "150px",
      noExport: true,
      render: (_val, row) => renderFeeInput(importFeePrices[row.id] ?? "", setImportFeePrices, row.id, setSelectedProductId),
    },
  ];


export default function Order() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { spinning, withSpinner } = useSpinner(false);

  const list = useOrderList();
  const isLg = useMinWidth(1024); // Tailwind lg (ADR rule 10): from here the table + wide toolbar, below it cards + the compact toolbar
  const tabsRef = useRef<HTMLDivElement>(null);
  const { orders: rows, counts, pagination, reload } = list;
  const [mergeTab, setMergeTab] = useState(false);
  const mergeFilter = { q: list.q, dateType: list.dateType, from: dmyToIso(list.dateFrom), to: dmyToIso(list.dateTo) };   // the list's search + dates: every tab number follows them
  const merge = useMergeCandidates(mergeFilter);   // always loaded: the tab's number is the customer count
  const mergeHistory = useMergeHistory(mergeFilter, mergeTab);   // รวมแล้ว: read only while the Merge Bills tab is open
  // the tab strip scrolls sideways on a phone: keep the active tab fully in view (on load and when it changes)
  useEffect(() => { tabsRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ inline: "nearest", block: "nearest" }); }, [list.tab, mergeTab, spinning]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  useEffect(() => { setSelected(new Set()); }, [rows]);

  const mergeReload = merge.reload;
  const historyReload = mergeHistory.reload;
  const handleSaved = useCallback(() => { reload(); mergeReload(); historyReload(); }, [reload, mergeReload, historyReload]);

  // ยกเลิกบิล / ↺ กู้คืนบิล (business-rules §5): one confirm dialog for the drawer and the table's "↺ กู้คืน" link
  const [billAction, setBillAction] = useState<{ action: OrderBillAction; target: OrderBillTarget } | null>(null);
  const [drawerReload, setDrawerReload] = useState(0);
  const [editOnOpen, setEditOnOpen] = useState(false);   // the row's ⋯ "✎ Edit Bill" opens the drawer in edit mode
  const restoreFromRow = (o: OrderListRowIF) => setBillAction({ action: "restore", target: {
    id: o.id, username: o.customer.username ?? "", type: typeLabel(o.is_rts, o.list.round), total: o.list.total_amount, paid: o.list.paid_amount,
    restoreTo: o.list.status_before_cancel ? getOrderStatusDisplay({ ...statusInput(o), status: o.list.status_before_cancel }).text : undefined,
  } });
  // Merge Bills (card #67): one confirm dialog for the main order's drawer; a merge or an unmerge reloads the list, the tab and the open drawer
  const [unmerge, setUnmerge] = useState<UnmergeTarget | null>(null);
  const [refundDone, setRefundDone] = useState<RefundTarget | null>(null);
  const merged = (message: string) => { handleSaved(); setEditOnOpen(false); setDrawerReload(n => n + 1); setToast(message); };
  const openOrder = (id: number) => { getOrder(id).then((order: OrderIF) => { setEditOnOpen(false); handleViewMore(order); }).catch(() => {/* silent, like ?orderId= */}); };
  const billDone = (action: OrderBillAction, id: number) => {
    handleSaved();                          // row, tab counts (and the Merge Bills customers)
    setEditOnOpen(false);                   // a reload after cancel / restore must not reopen edit mode
    setDrawerReload(n => n + 1);            // the drawer, when it is open
    setToast(`${action === "cancel" ? "ยกเลิกบิล" : "กู้คืนบิล"} ${formatOrderNo(id)} แล้ว`);
  };

  const {
    viewOrder,
    setViewOrder,
    isDetailsOpen,
    openDetails,
    closeDetails,
    handleViewMore,
    isUpdateStatusOpen,
    closeUpdateStatus,
    updateStatusOrders,
    newStatus,
    setNewStatus,
    removeSlip,
    setRemoveSlip,
    handleOpenUpdateStatus,
    handleConfirmUpdateStatus,
    isDeleteOpen,
    closeDelete,
    deleteTargetOrders,
    handleOpenDelete,
    handleConfirmDelete,
  } = useOrderModals({ withSpinner, onSaved: handleSaved });

  const { isOpen, openModal, closeModal } = useModal();
  const { isOpen: isAlertOpen, openModal: openAlert, closeModal: closeAlert } = useModal();
  const [editingProduct, setEditingProduct] = useState<OrderItemProduct | null>(null);

  const {
    products,
    selectedProductId,
    setSelectedProductId,
    selectedProduct,
    sheetProductId,
    setSheetProductId,
    sheetProduct,
    unitPrices,
    setUnitPrices,
    chinaShippingPrices,
    setChinaShippingPrices,
    importFeePrices,
    setImportFeePrices,
    localShippingPrice,
    setLocalShippingPrice,
    manageOrdersTabs,
    activeManageTab,
    setActiveManageTab,
    initialManageOrders,
    handleSaveOrders,
    isPreviewOpen,
    closePreviewModal,
    previewOrders,
    extraFees,
    setExtraFees,
    handleConfirmSaveOrders,
  } = useManageProducts({ withSpinner, openModal, closeModal, openAlert, onSaved: handleSaved });

  useEffect(() => {
    const idParam = searchParams.get("orderId");
    if (!idParam) return;
    const id = Number(idParam);
    if (!id) return;
    setSearchParams(prev => { prev.delete("orderId"); return prev; }, { replace: true });
    getOrder(id).then((order: OrderIF) => {
      setViewOrder(order);
      openDetails();
    }).catch(() => {/* silent */});
  }, [searchParams, setSearchParams, openDetails, setViewOrder]);

  const manageOrdersColumns = useMemo(
    () => getManageOrderColumns(
      unitPrices, setUnitPrices,
      chinaShippingPrices, setChinaShippingPrices,
      importFeePrices, setImportFeePrices,
      setSelectedProductId
    ),
    [
      unitPrices, setUnitPrices,
      chinaShippingPrices, setChinaShippingPrices,
      importFeePrices, setImportFeePrices,
      setSelectedProductId
    ]
  );

  const filtering = list.searchValue !== "" || list.dateFrom !== "" || list.dateTo !== "" || list.selectedStatuses.length > 0 || list.rtsFilter;
  const first = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.per_page + 1;
  const last = Math.min(pagination.page * pagination.per_page, pagination.total);
  const targets = rows.filter(o => selected.has(o.id));
  const manageable = targets.filter(o => (STATUS_MANAGE_ACTIONS[o.status]?.length ?? 0) > 0 && !o.bill2?.unit_prices_id);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const n = await list.exportCsv();
      setToast(`Export ${n} ออเดอร์ (ตามตัวกรองปัจจุบัน)`);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };

  const searchBox = (className: string, placeholder = "ค้นหา Order no. / Member / ชื่อ / เบอร์") => (
    <SmartSearchInput
      className={className}
      placeholder={placeholder}
      searchType={list.searchType}
      setSearchType={list.setSearchType}
      searchValue={list.searchValue}
      setSearchValue={list.setSearchValue}
      selectedStatuses={list.selectedStatuses}
      setSelectedStatuses={list.setSelectedStatuses}
      statusOptions={STATUS_FILTER_OPTIONS}
      rtsFilter={list.rtsFilter}
      setRtsFilter={list.setRtsFilter}
    />
  );

  const toggle = (id: number) => setSelected(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  if (spinning) {
    return <PageSpinner />;
  }

  return (
    <>
      <PageMeta
        title="Order Management | Jaonaichan Admin"
        description="Order Management: search, filter, sort and export orders"
      />
      <PageHeader compactOnMobile title="Order Management" description="ออเดอร์ทั้งหมด — ค้นหา กรองวันที่ เรียงลำดับ และส่งออก CSV" />

      <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
        {/* the strip's line lives on the wrapper; the strip's -mb-px lets the active tab's underline cover it, and nothing inside the strip hangs out of it, so it never scrolls up/down */}
        <div className="border-b border-gray-200 dark:border-gray-800">
        <div ref={tabsRef} role="tablist" aria-label="Order Management" className="-mb-px flex gap-4 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 sm:gap-6 sm:px-6">
          {[...TABS.map(t => ({ ...t, count: counts[t.value], active: !mergeTab && list.tab === t.value })), { value: "merge", label: "🔗 Merge Bills", count: merge.count, active: mergeTab }].map(t => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={t.active}
              onClick={() => { if (t.value === "merge") setMergeTab(true); else { setMergeTab(false); list.setTab(t.value as OrderTab); } }}
              className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 py-3 text-sm font-medium transition-colors ${t.active ? "border-brand-500 text-brand-500" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}
            >
              {t.label}
              {t.count !== null && <Badge size="sm" color={t.active ? "primary" : "light"}>{t.count}</Badge>}
            </button>
          ))}
        </div>
        </div>

        {mergeTab ? (
          <>
            {/* the list's search (Order no. / Member / name / phone) and date range apply; status filters and Export do not */}
            <div className="border-b border-gray-100 p-4 dark:border-white/[0.05] sm:p-6">{searchBox("w-full", "ค้นหา Order no. / Member / ชื่อ / เบอร์")}</div>
            <MergeBillsTab
              customers={merge.customers}
              count={merge.count}
              isLoading={merge.isLoading}
              loadError={merge.loadError}
              searching={list.q !== "" || mergeFilter.from !== "" || mergeFilter.to !== ""}
              onRetry={merge.reload}
              history={mergeHistory}
              onView={openOrder}
              onMerged={o => merged(`รวมบิลสำเร็จ → ${formatOrderNo(o.id)}${Number(o.detail?.merge?.collect) > 0 ? " · ส่งลิงก์บิลให้ลูกค้าทาง LINE" : ""}`)}
              onStale={handleSaved}
            />
          </>
        ) : (
          <>
            {!isLg ? (
              <OrderMobileToolbar
                search={searchBox("min-w-0 flex-1", "ค้นหาออเดอร์ / สมาชิก")}
                dateType={list.dateType}
                setDateType={list.setDateType}
                dateFrom={list.dateFrom}
                setDateFrom={list.setDateFrom}
                dateTo={list.dateTo}
                setDateTo={list.setDateTo}
                clearDates={list.clearDates}
                sort={list.sort}
                toggleSort={list.toggleSort}
                onExport={() => void exportCsv()}
                exportDisabled={exporting || pagination.total === 0}
              />
            ) : (
            <div className="flex flex-col gap-4 border-b border-gray-100 p-4 dark:border-white/[0.05] sm:p-6 xl:flex-row xl:items-start">
              {searchBox("w-full xl:flex-1")}
              <div className="grid grid-cols-2 gap-4 sm:flex sm:items-start">
                <div className="col-span-2 sm:col-auto sm:w-44">
                  <Select
                    options={DATE_TYPES}
                    placeholder={null}
                    defaultValue={list.dateType}
                    onChange={v => list.setDateType(v as typeof list.dateType)}
                  />
                </div>
                <div className="sm:w-36"><DateField id="order-date-from" label="วันที่เริ่ม" placeholder="dd/mm/yyyy" value={list.dateFrom} onChange={list.setDateFrom} /></div>
                <div className="sm:w-36"><DateField id="order-date-to" label="วันที่สิ้นสุด" placeholder="dd/mm/yyyy" value={list.dateTo} onChange={list.setDateTo} /></div>
                {(list.dateFrom || list.dateTo) && (
                  <Button variant="outline" size="sm" className="col-span-2 sm:col-auto" aria-label="ล้างวันที่" onClick={list.clearDates}>✕ ล้างวันที่</Button>
                )}
              </div>
              <Button variant="outline" size="sm" className="xl:shrink-0" startIcon={<DownloadIcon className="size-5 shrink-0" />} disabled={exporting || pagination.total === 0} onClick={() => void exportCsv()}>
                Export
              </Button>
            </div>
            )}

            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-4 py-3 dark:border-white/[0.05] sm:px-6">
                <span className="text-sm text-gray-600 dark:text-gray-300">เลือก {selected.size} ออเดอร์</span>
                {manageable.length > 0 && (
                  <button type="button" className={`${BULK_BTN} border-gray-200 text-gray-500 hover:border-brand-500 hover:bg-brand-50 hover:text-brand-500 dark:border-gray-700`} aria-label={`Manage ${manageable.length} Orders`} title={`Manage ${manageable.length} Orders`} onClick={() => initialManageOrders(manageable)}>
                    <BoxIcon className="size-5" />
                  </button>
                )}
                <button type="button" className={`${BULK_BTN} border-gray-200 text-gray-500 hover:border-brand-500 hover:bg-brand-50 hover:text-brand-500 dark:border-gray-700`} aria-label={`Update ${selected.size} Orders`} title={`Update ${selected.size} Orders`} onClick={() => handleOpenUpdateStatus(targets)}>
                  <PencilIcon className="size-5" />
                </button>
                <button type="button" className={`${BULK_BTN} border-gray-200 text-red-500 hover:border-red-500 hover:bg-red-50 hover:text-red-600 dark:border-gray-700`} aria-label={`Cancel ${selected.size} Orders`} title={`Cancel ${selected.size} Orders`} onClick={() => handleOpenDelete(targets)}>
                  <TrashBinIcon className="size-5" />
                </button>
              </div>
            )}

            {list.loadError ? (
              <div className="px-4 py-12 text-center sm:px-6">
                <p className="mb-4 text-sm text-error-600">โหลดออเดอร์ไม่สำเร็จ</p>
                <Button size="sm" onClick={reload}>ลองใหม่</Button>
              </div>
            ) : list.isLoading && rows.length === 0 ? (
              <p className="py-12 text-center text-sm text-gray-400">กำลังโหลดออเดอร์…</p>
            ) : rows.length === 0 ? (
              <div className="px-4 py-12 text-center sm:px-6">
                <p className="font-semibold text-gray-800 dark:text-white/90">{filtering || counts.all > 0 ? "ไม่พบออเดอร์ที่ตรงกับเงื่อนไข" : "ยังไม่มีออเดอร์"}</p>
                {(filtering || counts.all > 0) && <p className="text-sm text-gray-500 dark:text-gray-400">ลองเปลี่ยนคำค้นหา วันที่ หรือแท็บดูอีกครั้ง</p>}
              </div>
            ) : (
              <div aria-busy={list.isLoading} className={list.isLoading ? "opacity-60" : ""}>
                {isLg ? (
                  <OrderListTable
                    rows={rows}
                    sort={list.sort}
                    onSort={list.toggleSort}
                    selected={selected}
                    onToggle={toggle}
                    onToggleAll={checked => setSelected(checked ? new Set(rows.map(r => r.id)) : new Set())}
                    onView={o => { setEditOnOpen(false); handleViewMore(o); }}
                    onInvoice={o => navigate(`/jaonaichan/invoice/${o.id}`)}
                    onUpdateStatus={o => handleOpenUpdateStatus([o])}
                    onPack={o => navigate(`/barcode-pack?orderId=${o.id}`)}
                    onRestore={restoreFromRow}
                    onEditBill={o => { setEditOnOpen(true); handleViewMore(o); }}
                    onOpenOrder={openOrder}
                  />
                ) : (
                  <OrderListCards
                    rows={rows}
                    onView={o => { setEditOnOpen(false); handleViewMore(o); }}
                    onInvoice={o => navigate(`/jaonaichan/invoice/${o.id}`)}
                    onUpdateStatus={o => handleOpenUpdateStatus([o])}
                    onPack={o => navigate(`/barcode-pack?orderId=${o.id}`)}
                    onRestore={restoreFromRow}
                    onEditBill={o => { setEditOnOpen(true); handleViewMore(o); }}
                    onOpenOrder={openOrder}
                  />
                )}
              </div>
            )}

            <div className="flex flex-col gap-3 border-t border-gray-100 p-4 dark:border-white/[0.05] sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-theme-sm text-gray-500 dark:text-gray-400">
                <span>{first}–{last} of {pagination.total}</span>
                <span className="flex items-center gap-2">
                  แสดง
                  <span className="w-28">
                    <Select
                      options={PER_PAGE_OPTIONS.map(n => ({ value: String(n), label: String(n) }))}
                      placeholder={null}
                      defaultValue={String(list.perPage)}
                      onChange={v => list.setPerPage(Number(v))}
                    />
                  </span>
                  ต่อหน้า
                </span>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="flex-1 sm:flex-none" disabled={list.page <= 1} onClick={() => list.setPage(list.page - 1)}>Prev</Button>
                <Button variant="outline" size="sm" className="flex-1 sm:flex-none" disabled={list.page >= pagination.total_pages} onClick={() => list.setPage(list.page + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* above the order drawer (z-99999), so a cancel / restore made in the drawer is confirmed where the admin is looking */}
      {toast && <div className="relative z-100000"><Toast message={toast} ms={toast.includes("LINE") ? 6000 : undefined} onHide={() => setToast("")} /></div>}
      <AlertModal isOpen={exportFailed} onClose={() => setExportFailed(false)} variant="error" message="ส่งออกไม่สำเร็จ กรุณาลองใหม่" />

      {/* Modal Manage Orders */}
      <Modal
        isOpen={isOpen}
        onClose={closeModal}
        isFullscreen={true}
      >
          <div className="flex h-full w-full flex-col bg-white p-6 dark:bg-gray-900 lg:p-10">
            {/* Header */}
            <div className="shrink-0 px-2 pr-14">
              <h4 className="mb-3 font-semibold text-gray-800 text-title-sm dark:text-white/90">
                Manage Orders
              </h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                ตั้งราคาและค่าจัดส่งบิล 2 สำหรับออเดอร์ที่เลือก
              </p>
            </div>

            {/* Content */}
            {/* prevent entire content panel from scrolling as one unit */}
            <div className="min-h-0 flex-1 overflow-hidden px-2 pt-6">
              {/* flex flex-col + h-full propagates bounded height into the card body */}
              <ComponentTabCard
                tabs={manageOrdersTabs}
                onChange={setActiveManageTab}
                className="h-full flex flex-col min-h-0"
                classNameBody="flex-1 min-h-0 overflow-y-auto min-[1025px]:overflow-hidden"
              >
                {/* ≥1025px: same input lives in the desktop table's toolbar (toolbarExtra below) */}
                {activeManageTab === "bill2" && (
                  <div className="shrink-0 flex items-center gap-3 min-[1025px]:hidden">
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      Local Shipping (per order)
                    </label>
                    <div className="relative w-32">
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3 py-2 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
                        ฿
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={localShippingPrice}
                        onChange={(e) => setLocalShippingPrice(e.target.value.replace(/[^\d.]/g, ""))}
                        className="h-10 w-full rounded-lg border border-gray-300 bg-transparent pl-10 pr-3 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:focus:border-brand-800"
                      />
                    </div>
                  </div>
                )}

                {/* below 1025px the Card Body itself scrolls (see classNameBody above), so
                    nothing in here needs its own height/overflow — it just grows naturally.
                    At ≥1025px the desktop table takes over with its own internal scroll,
                    which is why flex-1/min-h-0 only kick in at that breakpoint. */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6 lg:gap-8 min-[1025px]:flex-1 min-[1025px]:min-h-0">
                  <div className="md:col-span-3 min-[1025px]:col-span-2 flex flex-col min-[1025px]:h-full min-[1025px]:min-h-0 min-w-0 pb-4 min-[1025px]:pb-0">
                    {/* Unique products By Orders */}
                    <div className="flex-1 min-h-0 hidden min-[1025px]:block">
                      <DataTableOne<OrderItemProduct>
                        title="Products"
                        subtitle="Manage and track all customer orders."
                        columns={manageOrdersColumns}
                        data={products}
                        rowKey="id"
                        searchable="header"
                        exportable="header"
                        selectedRowKey={selectedProductId ?? undefined}
                        onRowClick={(row) => setSelectedProductId(prev => prev === row.id ? null : row.id)}
                        onRowLongPress={(row) => setSheetProductId(row.id)}
                        scrollable
                        fillHeight
                        toolbarLeftExtra={activeManageTab === "bill2" && (
                          <div className="flex items-center gap-2">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
                              Local Shipping (per order)
                            </label>
                            <div className="relative w-32">
                              <span className="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3 py-2 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
                                ฿
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={localShippingPrice}
                                onChange={(e) => setLocalShippingPrice(e.target.value.replace(/[^\d.]/g, ""))}
                                className="h-10 w-full rounded-lg border border-gray-300 bg-transparent pl-10 pr-3 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:focus:border-brand-800"
                              />
                            </div>
                          </div>
                        )}
                      // rowHeight={75}
                      // scrollMaxHeight={350}
                      />
                    </div>

                    {/* Mobile Product Card List — visible only on ≤1024px.
                        No overflow/height here — Card Body (classNameBody above) is the scroll container. */}
                    <div className="min-[1025px]:hidden flex flex-col gap-3 pr-1">
                      {products.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                          <BoxIcon className="mb-2 size-10 text-gray-300 dark:text-gray-600" />
                          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">No products found</p>
                        </div>
                      ) : (
                        products.map((product) => {
                          const hasUnit = !!unitPrices[product.id];
                          const hasChina = !!chinaShippingPrices[product.id];
                          const hasImport = !!importFeePrices[product.id];
                          const hasPrices = hasUnit || hasChina || hasImport;

                          return (
                            <button
                              key={product.id}
                              type="button"
                              onClick={() => setEditingProduct(product)}
                              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all active:scale-[0.98] ${
                                hasPrices
                                  ? "border-brand-200 bg-brand-50/50 dark:border-brand-800/40 dark:bg-brand-900/10"
                                  : "border-gray-200 bg-white hover:border-gray-300 dark:border-gray-700 dark:bg-white/[0.02] dark:hover:border-gray-600"
                              }`}
                            >
                              <img
                                src={product.image?.thumbnail ?? product.image?.medium ?? ""}
                                alt={product.name}
                                className="h-12 w-12 shrink-0 rounded-lg object-cover bg-gray-100 dark:bg-gray-800"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                                  {product.name}
                                </p>
                                <p className="text-xs text-gray-400 dark:text-gray-500">{product.sku}</p>
                                {hasPrices && (
                                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                                    {hasUnit && (
                                      <span className="inline-flex items-center rounded-md bg-brand-100 px-1.5 py-0.5 text-[11px] font-medium text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                        ฿{unitPrices[product.id]}
                                      </span>
                                    )}
                                    {hasChina && (
                                      <span className="inline-flex items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                                        Ship ฿{chinaShippingPrices[product.id]}
                                      </span>
                                    )}
                                    {hasImport && (
                                      <span className="inline-flex items-center rounded-md bg-violet-100 px-1.5 py-0.5 text-[11px] font-medium text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                                        Import ฿{importFeePrices[product.id]}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                              <svg className="size-4 shrink-0 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                              </svg>
                            </button>
                          );
                        })
                      )}
                    </div>

                    
                    {activeManageTab === "bill2" && (
                      <div className="mt-3 shrink-0 rounded-lg border border-blue-100 bg-blue-50 p-3.5 text-sm text-blue-800 dark:border-blue-800/30 dark:bg-blue-900/20 dark:text-blue-300">
                        <p className="font-semibold mb-1">สูตรคำนวณยอดบิล 2 (ต่อออเดอร์):</p>
                        <p className="font-mono text-xs opacity-90 mb-1.5">
                          ยอดรวม = Σ(ราคาต่อหน่วย × จำนวน) + Σ(ค่าส่งจีนเฉลี่ยต่อชิ้น × จำนวน) + Σ(ค่านำเข้าเฉลี่ยต่อชิ้น × จำนวน) + ค่าจัดส่งพัสดุ
                        </p>
                        <ul className="list-disc pl-5 text-xs opacity-80 space-y-0.5">
                          <li>ค่าส่งจีนและค่านำเข้าเฉลี่ยต่อชิ้น = ยอดรวมของสินค้าที่กรอก ÷ จำนวนชิ้นทั้งหมดในรอบนี้</li>
                          <li>ค่าจัดส่งพัสดุ = ยอดตามที่ระบุด้านบนสุด (คิดต่อ 1 ออเดอร์)</li>
                        </ul>
                      </div>
                    )}
                  </div>
                  {/* flex flex-col h-full so ProductDetailsCard stretches to grid row height */}
                  <div className="hidden min-[1025px]:flex flex-col min-[1025px]:h-full min-[1025px]:min-h-0 min-w-0">
                    <ProductDetailsCard product={selectedProduct} />
                  </div>
                </div>
              </ComponentTabCard>
            </div>

            {/* Footer */}
            <div className="shrink-0 flex items-center justify-end gap-3 px-2 pt-6">
              <button
                onClick={closeModal}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-3 text-sm text-gray-700 ring-1 ring-inset ring-gray-300 transition hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/[0.03] dark:hover:text-gray-300"
              >
                Close
              </button>

              <button
                onClick={handleSaveOrders}
                disabled={spinning || Object.keys(unitPrices).length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-3 text-sm text-white shadow-theme-xs transition hover:bg-brand-600 disabled:bg-brand-300"
              >
                Save Orders
              </button>
            </div>
          </div>
      </Modal>

      {/* Modal: Save Orders Preview */}
      <Modal
        isOpen={isPreviewOpen}
        onClose={closePreviewModal}
        className="max-w-4xl m-4 p-6"
      >
        <div className="flex max-h-[85vh] flex-col">
          <div className="shrink-0 mb-5 pr-8">
            <h4 className="font-semibold text-gray-800 text-title-sm dark:text-white/90">
              ผลลัพธ์ — Bill 2 แต่ละ Order
            </h4>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              ตรวจสอบยอดก่อนบันทึก เพิ่มค่าใช้จ่ายอื่นๆ ต่อ order ได้ในช่อง "เพิ่มเติม"
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-auto -mx-6 px-6">
            <BillPreviewTable orders={previewOrders} extraFees={extraFees} setExtraFees={setExtraFees} />
          </div>

          <div className="shrink-0 flex items-center justify-end gap-3 pt-5">
            <button
              onClick={closePreviewModal}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-3 text-sm text-gray-700 ring-1 ring-inset ring-gray-300 transition hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/[0.03] dark:hover:text-gray-300"
            >
              ย้อนกลับ
            </button>
            <button
              onClick={handleConfirmSaveOrders}
              disabled={spinning}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-3 text-sm text-white shadow-theme-xs transition hover:bg-brand-600 disabled:bg-brand-300"
            >
              ยืนยันและบันทึก
            </button>
          </div>
        </div>
      </Modal>

      <BottomSheet
        isOpen={isOpen && sheetProductId !== null}
        onClose={() => setSheetProductId(null)}
        className="min-[1025px]:hidden"
        sheetClassName="!bg-white dark:!bg-gray-900"
        defaultSnap="peek"
        height="70vh"
      >
        <div className="h-full flex flex-col p-4">
          <ProductDetailsCard product={sheetProduct} />
        </div>
      </BottomSheet>

      {/* Mobile Edit Product Modal — for editing prices on small screens */}
      <Modal
        isOpen={editingProduct !== null}
        onClose={() => setEditingProduct(null)}
        className="max-w-[400px] p-5 sm:p-6"
      >
        {editingProduct && (
          <div>
            {/* Product Info */}
            <div className="flex items-center gap-3 mb-5">
              <img
                src={editingProduct.image?.thumbnail ?? editingProduct.image?.medium ?? ""}
                alt={editingProduct.name}
                className="h-14 w-14 shrink-0 rounded-xl object-cover bg-gray-100 dark:bg-gray-800"
              />
              <div className="min-w-0 pr-8">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                  {editingProduct.name}
                </h4>
                <p className="text-xs text-gray-400 dark:text-gray-500">{editingProduct.sku}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Price: ฿{Number(editingProduct.price).toLocaleString()}
                  {editingProduct.stock !== null && ` · Stock: ${editingProduct.stock}`}
                </p>
              </div>
            </div>

            {/* Input Fields */}
            <div className="space-y-4">
              {/* Unit Price */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                  Unit Price
                </label>
                <div className="relative">
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3 py-2.5 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
                    ฿
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={unitPrices[editingProduct.id] ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/[^\d.]/g, "");
                      const parts = raw.split(".");
                      const next = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}` : raw;
                      setUnitPrices((prev) => {
                        if (next === "") { const { [editingProduct.id]: _, ...rest } = prev; return rest; }
                        return { ...prev, [editingProduct.id]: next };
                      });
                    }}
                    className="h-11 w-full rounded-lg border border-gray-300 bg-transparent pl-10 pr-3 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                  />
                </div>
              </div>

              {/* China Shipping */}
              {activeManageTab === "bill2" && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    China Shipping (Total)
                  </label>
                  <div className="relative">
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3 py-2.5 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
                      ฿
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={chinaShippingPrices[editingProduct.id] ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d.]/g, "");
                        const parts = raw.split(".");
                        const next = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}` : raw;
                        setChinaShippingPrices((prev) => {
                          if (next === "") { const { [editingProduct.id]: _, ...rest } = prev; return rest; }
                          return { ...prev, [editingProduct.id]: next };
                        });
                      }}
                      className="h-11 w-full rounded-lg border border-gray-300 bg-transparent pl-10 pr-3 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                    />
                  </div>
                </div>
              )}

              {/* Import Fee */}
              {activeManageTab === "bill2" && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    Import Fee (Total)
                  </label>
                  <div className="relative">
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3 py-2.5 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
                      ฿
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={importFeePrices[editingProduct.id] ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^\d.]/g, "");
                        const parts = raw.split(".");
                        const next = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("").slice(0, 2)}` : raw;
                        setImportFeePrices((prev) => {
                          if (next === "") { const { [editingProduct.id]: _, ...rest } = prev; return rest; }
                          return { ...prev, [editingProduct.id]: next };
                        });
                      }}
                      className="h-11 w-full rounded-lg border border-gray-300 bg-transparent pl-10 pr-3 py-2 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Done Button */}
            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setEditingProduct(null)}
                className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white shadow-theme-xs transition hover:bg-brand-600"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
      <OrderDetails
        order={viewOrder}
        isOpen={isDetailsOpen}
        onClose={() => { setEditOnOpen(false); closeDetails(); }}
        onInvoice={o => navigate(`/jaonaichan/invoice/${o.id}`)}
        onUpdateStatus={o => handleOpenUpdateStatus([o])}
        onPack={o => navigate(`/barcode-pack?orderId=${o.id}`)}
        onCancelBill={target => setBillAction({ action: "cancel", target })}
        onRestoreBill={target => setBillAction({ action: "restore", target })}
        onUnmerge={setUnmerge}
        onRefundDone={setRefundDone}
        onOpenOrder={openOrder}
        reloadKey={drawerReload}
        editOnOpen={editOnOpen}
        onEditSaved={o => { setEditOnOpen(false); handleSaved(); setToast(`แก้ไขบิล ${formatOrderNo(o.id)} แล้ว`); }}
      />
      <UnmergeDialog
        target={unmerge}
        onClose={() => setUnmerge(null)}
        onStale={() => { handleSaved(); setDrawerReload(n => n + 1); }}
        onDone={() => { setUnmerge(null); merged("ยกเลิกการรวมแล้ว"); }}
      />
      <RefundDoneDialog
        target={refundDone}
        onClose={() => setRefundDone(null)}
        onStale={() => { handleSaved(); setDrawerReload(n => n + 1); }}
        onDone={() => { setRefundDone(null); merged("บันทึกการโอนคืนแล้ว"); }}
      />
      <OrderBillDialog
        action={billAction?.action ?? null}
        target={billAction?.target ?? null}
        onClose={() => setBillAction(null)}
        onDone={(action, order) => billDone(action, order.id)}
      />
      <AlertModal
        isOpen={isAlertOpen}
        onClose={closeAlert}
        variant="warning"
        message="ไม่มี Order ที่สามารถดำเนินการได้ในขณะนี้"
      />
      {/* Modal Update Status */}
      <Modal
        isOpen={isUpdateStatusOpen}
        onClose={closeUpdateStatus}
        className="max-w-[420px] p-6 lg:p-8"
      >
        <div>
          <h4 className="mb-1 text-lg font-semibold text-gray-800 dark:text-white/90">
            Update Order Status
          </h4>
          <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
            Updating {updateStatusOrders.length} order{updateStatusOrders.length !== 1 ? "s" : ""}
          </p>
          <div className="mb-5">
            <Label>New Status</Label>
            <Select
              key={isUpdateStatusOpen ? "open" : "closed"}
              options={updateStatusGroups(updateStatusOrders).map(key => ({ value: key, label: STATUS_DISPLAY_GROUPS[key].text }))}
              placeholder="Select new status"
              defaultValue={newStatus}
              onChange={setNewStatus}
            />
          </div>
          <div>
            <Checkbox
              label="Remove payment slip"
              checked={removeSlip}
              onChange={setRemoveSlip}
            />
            <p className="mt-1.5 ml-8 text-xs text-gray-400 dark:text-gray-500">
              Removes the uploaded payment slip from each order
            </p>
          </div>
          <div className="flex items-center justify-end gap-3 mt-6">
            <button
              onClick={closeUpdateStatus}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm text-gray-700 ring-1 ring-inset ring-gray-300 transition hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/[0.03] dark:hover:text-gray-300"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmUpdateStatus}
              disabled={!newStatus || spinning}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm text-white shadow-theme-xs transition hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Update Status
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Delete Orders */}
      <Modal
        isOpen={isDeleteOpen}
        onClose={closeDelete}
        className="max-w-[400px] p-6 lg:p-8"
      >
        <div>
          <h4 className="mb-2 text-lg font-semibold text-gray-800 dark:text-white/90">
            Cancel Orders
          </h4>
          <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">
            Are you sure you want to permanently delete {deleteTargetOrders.length} order{deleteTargetOrders.length !== 1 ? "s" : ""}? This action cannot be undone.
          </p>
          <div className="flex items-center justify-end gap-3">
            <button
              onClick={closeDelete}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm text-gray-700 ring-1 ring-inset ring-gray-300 transition hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/[0.03] dark:hover:text-gray-300"
            >
              Close
            </button>
            <button
              onClick={handleConfirmDelete}
              disabled={spinning}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-500 px-4 py-2.5 text-sm text-white shadow-theme-xs transition hover:bg-red-600 disabled:opacity-50"
            >
              Delete Permanently
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
