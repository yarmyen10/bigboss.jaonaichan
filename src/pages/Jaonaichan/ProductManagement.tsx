import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import PageBreadcrumb from "../../components/common/PageBreadCrumb";
import PageMeta from "../../components/common/PageMeta";
import PageSpinner from "../../components/common/PageSpinner";
import Input from "../../components/form/input/InputField";
import Label from "../../components/form/Label";
import Badge from "../../components/ui/badge/Badge";
import Button from "../../components/ui/button/Button";
import { Modal } from "../../components/ui/modal";
import { AlertModal } from "../../components/ui/modal/AlertModal";
import { ModalBody, ModalFooter, ModalHeader, ModalPanel } from "../../components/ui/modal/ModalSections";
import { CatIcon, DogIcon } from "../../components/ui/PetIcons";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "../../components/ui/table";
import { AlertIcon, CopyIcon, DownloadIcon, GearIcon, PencilIcon, PlusIcon, SearchOneIcon, TrashBinIcon } from "../../icons";
import type { PetType, Product, ProductType } from "../../interfaces/product.jaonaichan";
import { deleteProduct, getProducts, restoreProduct } from "../../services/jaonaichan";

// Spec: vault Specs/2026-12-09-product-management.md (phase 1 = this list, phase 2 = Add / Edit a Simple product: ProductForm.tsx). Designer's package: list.html / list.js / styles.css on the Trello card.
// Filtering runs here, on the whole list (like the mock). "ถังขยะ" (a status filter) asks the server for the trashed products instead: a row there only has กู้คืน, which brings the product back as a draft. Nothing is ever erased for good.

const PAGE_SIZE = 20;
const TYPE_LABEL: Record<ProductType, string> = { preorder: "Pre Order", ready: "Ready to Ship" };
const PET_LABEL: Record<PetType, string> = { cat: "แมว", dog: "หมา", both: "หมาและแมว" };
const CONFLICT_TEXT = {
  tag_only: "บิลคิดเป็น Ready to Ship (มีแท็ก rts) แต่หมวดไม่ใช่ Ready to ship อย่างเดียว",
  category_only: "หน้า Shop จัดเป็น Ready to ship แต่ไม่มีแท็ก rts จึงถูกคิดบิลแบบพรีออเดอร์",
} as const;
const EXPORT_COLUMNS = ["Product Type", "Category", "Product Code", "Product Name", "รสชาติ", "ปริมาณ", "คลังสินค้า"];

const TYPE_OPTIONS: { value: "all" | ProductType; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "preorder", label: "Pre Order" },
  { value: "ready", label: "Ready to Ship" },
];
type StatusFilter = "all" | Product["status"] | "trash";
const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "published", label: "เผยแพร่แล้ว" },
  { value: "draft", label: "ฉบับร่าง" },
  { value: "trash", label: "ถังขยะ" },
];
const RESTORED = "กู้คืนแล้ว เป็นฉบับร่าง — เปิดแก้ไขแล้วกดเผยแพร่";
const PET_OPTIONS: { value: "all" | PetType; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "cat", label: PET_LABEL.cat },
  { value: "dog", label: PET_LABEL.dog },
  { value: "both", label: PET_LABEL.both },
];

// ─── small pieces ────────────────────────────────────────────────────────────

interface SegProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}

/** the segmented filter (same look as ChartTab): full width with equal buttons on a phone, as wide as its labels from md */
function Seg<T extends string>({ label, value, options, onChange }: SegProps<T>) {
  return (
    <div role="group" aria-label={label} className="w-full md:w-auto">
      <p className="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-400">{label}</p>
      <div className="flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-900">
        {options.map(o => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`h-10 flex-1 whitespace-nowrap rounded-md px-3 text-theme-sm font-medium transition hover:text-gray-900 dark:hover:text-white md:flex-none ${
              value === o.value ? "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white" : "text-gray-500 dark:text-gray-400"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const PET_TONE: Record<PetType, string> = {
  cat: "bg-pink-50 text-pink-700 dark:bg-pink-500/15 dark:text-pink-400",
  dog: "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400",
  both: "bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-400",
};

function PetChip({ pet }: { pet: PetType }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-theme-xs font-medium ${PET_TONE[pet]}`}>
      {pet !== "dog" && <CatIcon />}
      {pet !== "cat" && <DogIcon />}
      {PET_LABEL[pet]}
    </span>
  );
}

function Thumb({ p }: { p: Product }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 dark:bg-white/[0.05]">
      {p.thumb ? (
        <img src={p.thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : p.pet === "dog" ? (
        <DogIcon className="text-2xl" />
      ) : (
        <CatIcon className="text-2xl" />
      )}
    </span>
  );
}

// whitespace-nowrap: a badge never breaks into two lines ("Ready to / Ship") when the table is tight; only the warning line may wrap
function TypeCell({ p }: { p: Product }) {
  return (
    <div className="whitespace-nowrap">
      <Badge size="sm" color={p.type === "ready" ? "primary" : "amber"}>{TYPE_LABEL[p.type]}</Badge>
      {p.conflict && (
        <p title={CONFLICT_TEXT[p.conflict]} className="mt-1 flex items-center gap-1 whitespace-normal text-theme-xs font-medium text-warning-600 dark:text-orange-400">
          <AlertIcon className="size-4 shrink-0" aria-hidden="true" />
          แท็กกับหมวดไม่ตรงกัน
        </p>
      )}
    </div>
  );
}

const TrashBadge = () => <Badge size="sm" color="light">ในถังขยะ</Badge>;

function StatusCell({ p }: { p: Product }) {
  const published = p.status === "published";
  return (
    <div className="shrink-0 whitespace-nowrap">
      <Badge size="sm" color={published ? "success" : "light"}>{published ? "เผยแพร่แล้ว" : "ฉบับร่าง"}</Badge>
      {published && !p.active && <p className="mt-1 text-theme-xs text-gray-500 dark:text-gray-400">ซ่อนจากหน้าร้าน</p>}
    </div>
  );
}

function Stock({ n }: { n: number | null }) {
  if (n === null) return <span className="text-gray-500 dark:text-gray-400">—</span>;
  if (n === 0) return <span className="font-semibold text-error-600 dark:text-error-500">หมด</span>;
  return <span className={`font-semibold tabular-nums ${n < 10 ? "text-amber-600 dark:text-amber-400" : "text-gray-800 dark:text-white/90"}`}>{n}</span>;
}

function DeleteButton({ p, onClick }: { p: Product; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`ลบสินค้า ${p.name}`}
      onClick={onClick}
      className="flex size-10 shrink-0 items-center justify-center rounded-lg text-error-600 hover:bg-gray-100 dark:text-error-500 dark:hover:bg-white/[0.05]"
    >
      <TrashBinIcon className="size-5" />
    </button>
  );
}

const ROW_LINK = "flex size-10 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/[0.05]";

/** edit, duplicate, delete; the first two are links, so "open in a new tab" works */
function RowActions({ p, onDelete }: { p: Product; onDelete: () => void }) {
  return (
    <div className="flex shrink-0 items-center justify-end">
      <Link to={`/jaonaichan/products/${p.id}`} aria-label={`แก้ไขสินค้า ${p.name}`} className={ROW_LINK}>
        <PencilIcon className="size-5" />
      </Link>
      <Link to={`/jaonaichan/products/new?copy=${p.id}`} aria-label={`ทำสำเนาสินค้า ${p.name}`} title="ทำสำเนา" className={ROW_LINK}>
        <CopyIcon className="size-5" />
      </Link>
      <DeleteButton p={p} onClick={onDelete} />
    </div>
  );
}

/** the only thing a trashed row offers */
function RestoreButton({ p, onClick }: { p: Product; onClick: () => void }) {
  return (
    <div className="flex shrink-0 items-center justify-end">
      <Button variant="outline" size="sm" className="shrink-0 whitespace-nowrap" onClick={onClick} aria-label={`กู้คืนสินค้า ${p.name}`}>กู้คืน</Button>
    </div>
  );
}

const TH = "whitespace-nowrap p-4 text-start text-theme-xs font-medium text-gray-500 first:pl-6 last:pr-6 dark:text-gray-400";
const TD = "p-4 text-theme-sm first:pl-6 last:pr-6";

// ─── page ────────────────────────────────────────────────────────────────────

export default function ProductManagement() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | ProductType>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [pet, setPet] = useState<"all" | PetType>("all");
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [toast, setToast] = useState<{ text: string; ms: number } | null>(null);
  const [error, setError] = useState("");
  const [listIsTrash, setListIsTrash] = useState(false);   // which list `products` holds right now
  const inTrash = status === "trash";
  const latest = useRef(0);   // a slow answer for the list we just left must not replace the one we are on

  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    setLoadError(false);
    try {
      const res = await getProducts(inTrash);
      if (mine !== latest.current) return;
      if (!res.success || !res.data) throw new Error(res.message || "load failed");
      setProducts(res.data);
      setListIsTrash(inTrash);
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      if (mine === latest.current) setLoadError(true);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [inTrash]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.ms);
    return () => clearTimeout(t);
  }, [toast]);
  const waiting = loading || (listIsTrash !== inTrash && !loadError);   // the rows on screen are of the other list until the new one arrives

  // a new search / filter starts again from page 1 — in the same update, so the old page number never shows for a moment
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return products.filter(p =>
      (!s || p.code.toLowerCase().includes(s) || p.name.toLowerCase().includes(s)) &&
      (type === "all" || p.type === type) &&
      (status === "all" || inTrash || p.status === status) &&
      (pet === "all" || p.pet === pet));
  }, [products, q, type, status, inTrash, pet]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  const remove = async (p: Product) => {
    setDeleting(true);
    try {
      const res = await deleteProduct(p.id);
      if (!res.success) { setError(res.message || "ลบไม่สำเร็จ กรุณาลองใหม่"); return; }
      setProducts(ps => ps.filter(x => x.id !== p.id));
      setToast({ text: "ลบสินค้าเรียบร้อยแล้ว (ย้ายไปถังขยะ)", ms: 3000 });
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      setError("ลบไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setDeleting(false);
    }
  };

  const restore = async (p: Product) => {
    setRestoring(true);
    try {
      const res = await restoreProduct(p.id);
      if (!res.success) { setError(res.message || "กู้คืนไม่สำเร็จ กรุณาลองใหม่"); void load(); return; }   // 404 / 422: the trash is not what we thought, so read it again
      setProducts(ps => ps.filter(x => x.id !== p.id));
      setToast({ text: RESTORED, ms: 6000 });
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      setError("กู้คืนไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setRestoring(false);
    }
  };

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const XLSX = await import("xlsx");   // loaded on demand: the page itself stays small
      const head = EXPORT_COLUMNS;
      const body = rows.map(p => [TYPE_LABEL[p.type], p.categories.join(", "), p.code, p.name, p.flavors.join(", "), p.sizes.join(", "), p.stock ?? ""]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), "Products");
      XLSX.writeFile(wb, `products-${new Date().toLocaleDateString("sv-SE")}.xlsx`);   // sv-SE = yyyy-mm-dd, in the local time zone
      setExportOpen(false);
      setToast({ text: "ดาวน์โหลดไฟล์ Excel สำเร็จ", ms: 3000 });
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);
      setError("ส่งออกไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageMeta title="การจัดการสินค้า | Jaonaichan Admin" description="Product list: search, filter, export and remove products" />
      <PageBreadcrumb pageTitle="การจัดการสินค้า" />
      {(deleting || restoring) && <PageSpinner />}

      <div className="space-y-6">
        <div className="-mt-4 flex items-center justify-between gap-2">
          <p className="text-sm text-gray-500 dark:text-gray-400">Product Management — รายการสินค้าทั้งหมดและการจัดการสต๊อก</p>
          <Link to="/jaonaichan/settings/products" aria-label="ตั้งค่า" title="ตั้งค่า" className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-brand-500 hover:bg-gray-100 hover:text-brand-600 dark:hover:bg-white/[0.06]"><GearIcon className="size-6" aria-hidden="true" /></Link>
        </div>

        <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          <div className="space-y-4 border-b border-gray-100 p-4 dark:border-white/[0.05] sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative sm:w-full sm:max-w-sm">
                <Label htmlFor="product-search" className="sr-only">ค้นหาสินค้า</Label>
                <span className="absolute left-4 top-1/2 z-1 -translate-y-1/2 text-gray-500 dark:text-gray-400"><SearchOneIcon /></span>
                <Input id="product-search" value={q} placeholder="ค้นหารหัสสินค้า หรือ ชื่อสินค้า" className="pl-11" onChange={e => reset(setQ)(e.target.value)} />
              </div>
              <div className="flex gap-3">
                <Button variant="outline" size="sm" className="flex-1 sm:flex-none" startIcon={<DownloadIcon className="size-5 shrink-0" />} disabled={waiting || inTrash || rows.length === 0} onClick={() => setExportOpen(true)}>
                  Export
                </Button>
                <Link to="/jaonaichan/products/new" className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-brand-500 px-4 py-3 text-sm text-white shadow-theme-xs transition hover:bg-brand-600 sm:flex-none">
                  <PlusIcon className="size-4 shrink-0" />
                  เพิ่มสินค้าใหม่
                </Link>
              </div>
            </div>
            <div className="flex flex-col gap-4 md:flex-row md:flex-wrap">
              <Seg label="ประเภท" value={type} options={TYPE_OPTIONS} onChange={reset(setType)} />
              <Seg label="สถานะ" value={status} options={STATUS_OPTIONS} onChange={reset(setStatus)} />
              <Seg label="สัตว์เลี้ยง" value={pet} options={PET_OPTIONS} onChange={reset(setPet)} />
            </div>
            {inTrash && <p className="text-sm text-gray-500 dark:text-gray-400">สินค้าในถังขยะ — กด "กู้คืน" เพื่อนำกลับมาเป็นฉบับร่าง (ยังไม่แสดงบนหน้าร้านจนกว่าจะเผยแพร่)</p>}
          </div>

          {waiting ? (
            <p className="py-12 text-center text-sm text-gray-400">กำลังโหลดสินค้า…</p>
          ) : loadError ? (
            <div className="py-12 text-center">
              <p className="mb-4 text-sm text-error-600">โหลดข้อมูลไม่สำเร็จ</p>
              <Button size="sm" onClick={() => void load()}>ลองใหม่</Button>
            </div>
          ) : rows.length === 0 ? (
            <div className="px-4 py-12 text-center sm:px-6">
              <p className="font-semibold text-gray-800 dark:text-white/90">{products.length ? "ไม่พบสินค้าที่ค้นหา" : inTrash ? "ถังขยะว่างเปล่า" : "ยังไม่มีสินค้า"}</p>
              {products.length > 0 && <p className="text-sm text-gray-500 dark:text-gray-400">ลองเปลี่ยนคำค้นหาหรือตัวกรองดูอีกครั้ง</p>}
            </div>
          ) : (
            <>
              {/* lg and up: table */}
              <div className="hidden overflow-x-auto lg:block">
                <Table>
                  <TableHeader className="border-b border-gray-100 dark:border-white/[0.05]">
                    <TableRow>
                      <TableCell isHeader className={TH}>รหัสสินค้า</TableCell>
                      <TableCell isHeader className={TH}>ชื่อสินค้า</TableCell>
                      <TableCell isHeader className={TH}>ประเภท</TableCell>
                      <TableCell isHeader className={TH}>Pet Type</TableCell>
                      <TableCell isHeader className={TH}>คลังสินค้า</TableCell>
                      <TableCell isHeader className={TH}>สถานะ</TableCell>
                      <TableCell isHeader className={`${TH} text-end`}>จัดการ</TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map(p => (
                      <TableRow key={p.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-white/[0.05] dark:hover:bg-white/[0.02]">
                        <TableCell className={`${TD} whitespace-nowrap font-mono text-gray-500 dark:text-gray-400`}>{p.code || "—"}</TableCell>
                        <TableCell className={`${TD} font-semibold text-gray-800 dark:text-white/90`}>
                          <div className="flex items-center gap-3"><Thumb p={p} /><span>{p.name}</span></div>
                        </TableCell>
                        <TableCell className={TD}><TypeCell p={p} /></TableCell>
                        <TableCell className={TD}><PetChip pet={p.pet} /></TableCell>
                        <TableCell className={TD}><Stock n={p.stock} /></TableCell>
                        <TableCell className={TD}>{inTrash ? <TrashBadge /> : <StatusCell p={p} />}</TableCell>
                        <TableCell className={`${TD} text-end`}>{inTrash ? <RestoreButton p={p} onClick={() => void restore(p)} /> : <RowActions p={p} onDelete={() => setToDelete(p)} />}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* below lg: cards */}
              <ul className="divide-y divide-gray-100 lg:hidden dark:divide-white/[0.05]">
                {shown.map(p => (
                  <li key={p.id} className="space-y-2 p-4 sm:px-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Thumb p={p} />
                        <div className="min-w-0">
                          <p className="font-mono text-theme-xs text-gray-500 dark:text-gray-400">{p.code || "—"}</p>
                          <p className="break-words font-semibold text-gray-800 dark:text-white/90">{p.name}</p>
                        </div>
                      </div>
                      {inTrash ? <TrashBadge /> : <StatusCell p={p} />}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <TypeCell p={p} />
                        <PetChip pet={p.pet} />
                        <span className="whitespace-nowrap text-theme-sm text-gray-500 dark:text-gray-400">คลัง: <Stock n={p.stock} /></span>
                      </div>
                      {inTrash ? <RestoreButton p={p} onClick={() => void restore(p)} /> : <RowActions p={p} onDelete={() => setToDelete(p)} />}
                    </div>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-3 border-t border-gray-100 p-4 dark:border-white/[0.05] sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-theme-sm text-gray-500 dark:text-gray-400">แสดง {rows.length} จาก {products.length} รายการ{pages > 1 && ` · หน้า ${cur}/${pages}`}</p>
                {pages > 1 && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1 sm:flex-none" disabled={cur === 1} onClick={() => setPage(cur - 1)}>ก่อนหน้า</Button>
                    <Button variant="outline" size="sm" className="flex-1 sm:flex-none" disabled={cur === pages} onClick={() => setPage(cur + 1)}>ถัดไป</Button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        <p className="text-theme-xs text-gray-500 dark:text-gray-400">
          เคล็ดลับ: ฉบับร่างไม่แสดงบนหน้าร้านเสมอ ส่วนสินค้าที่เผยแพร่แล้วแต่ "ซ่อนจากหน้าร้าน" จะไม่ขึ้นใน Shop / หมวด / ค้นหา ·
          ประเภท Ready to Ship ดูจากแท็ก rts (ตัวเดียวกับที่ระบบบิลใช้แยกออเดอร์) ถ้าขึ้น "แท็กกับหมวดไม่ตรงกัน" แปลว่าหน้า Shop (ดูจากหมวด) กับบิล (ดูจากแท็ก) มองสินค้านี้ไม่ตรงกัน ให้กดแก้ไขแล้วบันทึก ระบบจัดหมวดกับแท็กให้ตรงกับประเภทที่เลือก ·
          ลบ = ย้ายไปถังขยะ กู้คืนได้ที่ตัวกรองสถานะ "ถังขยะ" ในหน้านี้ (กลับมาเป็นฉบับร่าง)
        </p>
      </div>

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-4 z-50 flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-lg dark:border-gray-800 dark:bg-gray-900 sm:inset-x-auto sm:right-6">
          <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500">✓</span>
          <p className="text-sm font-medium text-gray-800 dark:text-white/90">{toast.text}</p>
        </div>
      )}

      <Modal isOpen={exportOpen} onClose={() => setExportOpen(false)} className="m-4 w-full max-w-lg">
        <ModalPanel>
          <ModalHeader>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">ส่งออกข้อมูลสินค้า (Excel)</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">ระบบจะส่งออกเฉพาะคอลัมน์ต่อไปนี้ ตามผลการค้นหา/ตัวกรองปัจจุบัน ({rows.length} รายการ)</p>
          </ModalHeader>
          <ModalBody>
            <ul className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-white/[0.02]">
              {EXPORT_COLUMNS.map(c => (
                <li key={c} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <span aria-hidden="true" className="text-success-600 dark:text-success-500">✓</span>
                  {c}
                </li>
              ))}
            </ul>
          </ModalBody>
          <ModalFooter>
            <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={() => setExportOpen(false)}>ยกเลิก</Button>
            <Button size="sm" className="flex-1 sm:flex-none" disabled={exporting} onClick={() => void exportXlsx()}>ดาวน์โหลด Excel</Button>
          </ModalFooter>
        </ModalPanel>
      </Modal>

      <AlertModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        variant="error"
        title="ยืนยันการลบสินค้า"
        message={toDelete ? `คุณต้องการลบ "${toDelete.name}"${toDelete.code ? ` (${toDelete.code})` : ""} ใช่หรือไม่? สินค้าจะถูกย้ายไปถังขยะ และกู้คืนได้ที่ตัวกรองสถานะ "ถังขยะ" ในหน้านี้` : ""}
        confirmLabel="ลบสินค้า"
        cancelLabel="ยกเลิก"
        onConfirm={() => { const p = toDelete; setToDelete(null); if (p) void remove(p); }}
      />
      <AlertModal isOpen={error !== ""} onClose={() => setError("")} variant="error" message={error} />
    </>
  );
}
