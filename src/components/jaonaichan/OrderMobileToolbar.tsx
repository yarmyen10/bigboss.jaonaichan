import { useState, type ReactNode } from "react";
import type { OrderDateType, OrderSortDir, OrderSortKey } from "../../interfaces/order.jaonaichan";
import { DownloadIcon, FunnelIcon } from "../../icons";
import Button from "../ui/button/Button";
import Select from "../form/Select";
import Label from "../form/Label";
import DateField from "./DateField";
import { COLUMNS } from "./OrderListTable";

const DATE_TYPES = [
  { value: "created", label: "วันที่สั่งซื้อ" },
  { value: "paid", label: "วันที่จ่าย" },
  { value: "cancelled", label: "วันที่ยกเลิก" },
];

interface Props {
  /** the search box (same one the wide toolbar uses) */
  search: ReactNode;
  dateType: OrderDateType;
  setDateType: (t: OrderDateType) => void;
  dateFrom: string;
  setDateFrom: (v: string) => void;
  dateTo: string;
  setDateTo: (v: string) => void;
  clearDates: () => void;
  sort: { key: OrderSortKey; dir: OrderSortDir };
  /** same call the table headers make: a new key starts at its default direction, the same key flips */
  toggleSort: (key: OrderSortKey) => void;
  onExport: () => void;
  exportDisabled: boolean;
  /** the "รอคืนเงิน" tab: search and dates only */
  datesOnly?: boolean;
}

// The Order Management toolbar below lg: search + กรอง (funnel icon) + Export on one line; dates and sort (the table's column headers are gone) open in a panel in the page flow.
export default function OrderMobileToolbar({ search, dateType, setDateType, dateFrom, setDateFrom, dateTo, setDateTo, clearDates, sort, toggleSort, onExport, exportDisabled, datesOnly = false }: Props) {
  const [open, setOpen] = useState(false);
  const active = (dateFrom || dateTo ? 1 : 0) + (!datesOnly && (sort.key !== "id" || sort.dir !== "desc") ? 1 : 0);

  return (
    <div className="border-b border-gray-100 p-4 dark:border-white/[0.05]">
      <div className="flex items-start gap-2">
        {search}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="order-filter-panel"
          aria-label={active > 0 ? `กรอง (ใช้อยู่ ${active})` : "กรอง"}
          title="กรอง"
          onClick={() => setOpen(o => !o)}
          className={`relative inline-flex size-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${open || active ? "bg-brand-50 text-brand-500 ring-brand-300 dark:bg-brand-500/10 dark:ring-brand-800" : "bg-white text-gray-700 ring-gray-300 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700"}`}
        >
          <FunnelIcon className="size-5" aria-hidden="true" />
          {active > 0 && <span data-filter-count aria-hidden="true" className="absolute -right-1 -top-1 inline-flex size-5 items-center justify-center rounded-full bg-brand-500 text-theme-xs font-medium text-white">{active}</span>}
        </button>
        {!datesOnly && <button
          type="button"
          aria-label="Export"
          title="Export"
          disabled={exportDisabled}
          onClick={onExport}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-white text-gray-700 ring-1 ring-inset ring-gray-300 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700"
        >
          <DownloadIcon className="size-5" aria-hidden="true" />
        </button>}
      </div>

      {open && (
        <div id="order-filter-panel" className="mt-4 grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <Label htmlFor="order-m-date-type">ประเภทวันที่</Label>
            <Select id="order-m-date-type" options={DATE_TYPES} placeholder={null} defaultValue={dateType} onChange={v => setDateType(v as OrderDateType)} />
          </div>
          <div>
            <Label htmlFor="order-date-from">วันที่เริ่ม</Label>
            <DateField id="order-date-from" label="วันที่เริ่ม" value={dateFrom} onChange={setDateFrom} />
          </div>
          <div>
            <Label htmlFor="order-date-to">วันที่สิ้นสุด</Label>
            <DateField id="order-date-to" label="วันที่สิ้นสุด" value={dateTo} onChange={setDateTo} />
          </div>
          {(dateFrom || dateTo) && (
            <Button variant="outline" size="sm" className="col-span-2" aria-label="ล้างวันที่" onClick={clearDates}>✕ ล้างวันที่</Button>
          )}
          {!datesOnly && <div className="col-span-2">
            <Label htmlFor="order-m-sort">เรียงตาม</Label>
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  id="order-m-sort"
                  options={COLUMNS.map(c => ({ value: c.key, label: c.label }))}
                  placeholder={null}
                  defaultValue={sort.key}
                  onChange={v => { if (v !== sort.key) toggleSort(v as OrderSortKey); }}
                />
              </div>
              <Button variant="outline" size="sm" className="h-11 shrink-0 !py-0" aria-label="สลับทิศทางการเรียง" onClick={() => toggleSort(sort.key)}>
                {sort.dir === "asc" ? "▲ น้อย→มาก" : "▼ มาก→น้อย"}
              </Button>
            </div>
          </div>}
        </div>
      )}
    </div>
  );
}
