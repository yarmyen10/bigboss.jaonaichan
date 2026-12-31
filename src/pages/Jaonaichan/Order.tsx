import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import PageHeader from "../../components/common/PageHeader";
import PageMeta from "../../components/common/PageMeta";
import { Order as OrderIF, OrderListRow as OrderListRowIF, OrderTab } from "../../interfaces/order.jaonaichan"
import Badge from "../../components/ui/badge/Badge";
import { getOrder } from "../../services/jaonaichan";
import { STATUS_DISPLAY_GROUPS, STATUS_FILTER_OPTIONS, updateStatusGroups } from "../../config/orderStatus.jaonaichan";
import OrderListTable, { statusInput, typeLabel } from "../../components/jaonaichan/OrderListTable";
import OrderListCards from "../../components/jaonaichan/OrderListCards";
import OrderMobileToolbar from "../../components/jaonaichan/OrderMobileToolbar";
import OrderBillDialog, { OrderBillAction, OrderBillTarget } from "../../components/jaonaichan/OrderBillDialog";
import { getOrderStatusDisplay } from "../../config/orderStatus.jaonaichan";
import { baht } from "../../utils/baht";
import { formatOrderNo } from "../../utils/orderNo";
import DateField from "../../components/jaonaichan/DateField";
import SmartSearchInput from "../../components/jaonaichan/SmartSearchInput";
import { DownloadIcon, PencilIcon, TrashBinIcon } from "../../icons";
import Button from "../../components/ui/button/Button";
import Select from "../../components/form/Select";
import Label from "../../components/form/Label";

import { Modal } from "../../components/ui/modal";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import Toast from "../../components/ui/toast/Toast";
import { useMinWidth } from "../../hooks/useMinWidth";

import Checkbox from "../../components/form/input/Checkbox";
import { useSpinner } from "../../hooks/useSpinner";
import PageSpinner from "../../components/common/PageSpinner";
import OrderDetails from "../../components/jaonaichan/OrderDetails";
import { dmyToIso, PER_PAGE_OPTIONS, useOrderList } from "../../hooks/jaonaichan/useOrderList";
import { useMergeCandidates, useMergeHistory, useRefunds } from "../../hooks/jaonaichan/useMergeCandidates";
import MergeBillsTab from "../../components/jaonaichan/MergeBillsTab";
import UnmergeDialog, { UnmergeTarget } from "../../components/jaonaichan/UnmergeDialog";
import RefundDoneDialog, { RefundTarget } from "../../components/jaonaichan/RefundDoneDialog";
import RefundAccountDialog from "../../components/jaonaichan/RefundAccountDialog";
import RefundsTab from "../../components/jaonaichan/RefundsTab";
import { useOrderModals } from "../../hooks/jaonaichan/useOrderModals";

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

export default function Order() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { spinning, withSpinner } = useSpinner(false);

  const list = useOrderList();
  const isLg = useMinWidth(1024); // Tailwind lg (ADR rule 10): from here the table + wide toolbar, below it cards + the compact toolbar
  const tabsRef = useRef<HTMLDivElement>(null);
  const { orders: rows, counts, pagination, reload } = list;
  const [side, setSide] = useState<"refund" | "merge" | null>(null);   // the tabs that are not a filter of the order list
  const mergeTab = side === "merge", refundTab = side === "refund";
  const mergeFilter = { q: list.q, dateType: list.dateType, from: dmyToIso(list.dateFrom), to: dmyToIso(list.dateTo) };   // the list's search + dates: every tab number follows them
  const merge = useMergeCandidates(mergeFilter);   // always loaded: the tab's number is the customer count
  const refunds = useRefunds(mergeFilter);         // likewise: the tab's number is the refunds not transferred yet
  const mergeHistory = useMergeHistory(mergeFilter, mergeTab);   // รวมแล้ว: read only while the Merge Bills tab is open
  // the tab strip scrolls sideways on a phone: keep the active tab fully in view (on load and when it changes)
  useEffect(() => { tabsRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ inline: "nearest", block: "nearest" }); }, [list.tab, side, spinning]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState("");
  const [exporting, setExporting] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => { setSelected(new Set()); }, [rows]);

  const mergeReload = merge.reload;
  const historyReload = mergeHistory.reload;
  const refundsReload = refunds.reload;
  const handleSaved = useCallback(() => { reload(); mergeReload(); historyReload(); refundsReload(); }, [reload, mergeReload, historyReload, refundsReload]);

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
  // รอคืนเงิน (card #89): the two dialogs of the tab and of the drawer's refund boxes
  const [refundDone, setRefundDone] = useState<RefundTarget | null>(null);
  const [refundAccount, setRefundAccount] = useState<RefundTarget | null>(null);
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

  const filtering = list.searchValue !== "" || list.dateFrom !== "" || list.dateTo !== "" || list.selectedStatuses.length > 0 || list.rtsFilter;
  const first = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.per_page + 1;
  const last = Math.min(pagination.page * pagination.per_page, pagination.total);
  const targets = rows.filter(o => selected.has(o.id));

  const exportCsv = async () => {
    setExporting(true);
    try {
      const n = await list.exportCsv();
      setToast(`Export ${n} ออเดอร์ (ตามตัวกรองปัจจุบัน)`);
    } catch {
      setFailure("ส่งออกไม่สำเร็จ กรุณาลองใหม่");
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
          {[
            ...TABS.map(t => ({ ...t, count: counts[t.value], active: !side && list.tab === t.value })),
            { value: "refund", label: "รอคืนเงิน", count: refunds.items && refunds.items.filter(i => i.state !== "done").length, active: refundTab },
            { value: "merge", label: "🔗 Merge Bills", count: merge.count, active: mergeTab },
          ].map(t => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={t.active}
              onClick={() => { if (t.value === "merge" || t.value === "refund") setSide(t.value); else { setSide(null); list.setTab(t.value as OrderTab); } }}
              className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 py-3 text-sm font-medium transition-colors ${t.active ? "border-brand-500 text-brand-500" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}
            >
              {t.label}
              {t.count !== null && (t.value === "refund" && t.count > 0 ? <Badge size="sm" variant="solid" color="error">{t.count}</Badge> : <Badge size="sm" color={t.active ? "primary" : "light"}>{t.count}</Badge>)}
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
                datesOnly={refundTab}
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
              {!refundTab && <Button variant="outline" size="sm" className="xl:shrink-0" startIcon={<DownloadIcon className="size-5 shrink-0" />} disabled={exporting || pagination.total === 0} onClick={() => void exportCsv()}>
                Export
              </Button>}
            </div>
            )}

            {refundTab ? (
              <RefundsTab
                items={refunds.items}
                isLoading={refunds.isLoading}
                loadError={refunds.loadError}
                searching={list.q !== "" || mergeFilter.from !== "" || mergeFilter.to !== ""}
                onRetry={refunds.reload}
                onView={openOrder}
                onAccount={setRefundAccount}
                onTransfer={setRefundDone}
                onCopied={ok => ok ? setToast("คัดลอกเลขบัญชีแล้ว") : setFailure("คัดลอกไม่สำเร็จ กรุณาเลือกเลขบัญชีแล้วคัดลอกเอง")}
              />
            ) : <>
            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-4 py-3 dark:border-white/[0.05] sm:px-6">
                <span className="text-sm text-gray-600 dark:text-gray-300">เลือก {selected.size} ออเดอร์</span>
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
            </>}
          </>
        )}
      </section>

      {/* above the order drawer (z-99999), so a cancel / restore made in the drawer is confirmed where the admin is looking */}
      {toast && <div className="relative z-100000"><Toast message={toast} ms={toast.includes("LINE") ? 6000 : undefined} onHide={() => setToast("")} /></div>}
      <AlertModal isOpen={failure !== ""} onClose={() => setFailure("")} variant="error" message={failure} />

      <OrderDetails
        order={viewOrder}
        isOpen={isDetailsOpen}
        onClose={() => { setEditOnOpen(false); closeDetails(); }}
        onInvoice={o => navigate(`/jaonaichan/invoice/${o.id}`)}
        onUpdateStatus={o => handleOpenUpdateStatus([o])}
        onPack={o => navigate(`/barcode-pack?orderId=${o.id}`)}
        onCancelBill={target => setBillAction({ action: "cancel", target })}
        onRestoreBill={target => setBillAction({ action: "restore", target })}
        onExtraReviewed={merged}
        onUnmerge={setUnmerge}
        onRefundDone={setRefundDone}
        onRefundAccount={setRefundAccount}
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
        onDone={() => { setRefundDone(null); merged(`บันทึกแล้ว · โอนคืน ${refundDone?.username ?? ""} ${baht(refundDone?.refund.amount ?? 0)}`); }}
      />
      {refundAccount && (
        <RefundAccountDialog
          target={refundAccount}
          onClose={() => setRefundAccount(null)}
          onStale={() => { handleSaved(); setDrawerReload(n => n + 1); }}
          onDone={() => { setRefundAccount(null); merged("บันทึกบัญชีแล้ว · รอโอนคืน"); }}
        />
      )}
      <OrderBillDialog
        action={billAction?.action ?? null}
        target={billAction?.target ?? null}
        onClose={() => setBillAction(null)}
        onDone={(action, order) => billDone(action, order.id)}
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
