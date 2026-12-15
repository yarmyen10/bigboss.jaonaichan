import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { getProducts } from "../../services/jaonaichan";
import type { Product } from "../../interfaces/product.jaonaichan";
import { CatIcon, DogIcon } from "../ui/PetIcons";
import { AngleRightIcon } from "../../icons";

/** at or below this a counted stock is "ใกล้หมด" */
const LOW = 5;

const FILTERS: { key: string; label: string; match: (p: Product) => boolean }[] = [
  { key: "all", label: "ทั้งหมด", match: () => true },
  { key: "low", label: "ใกล้หมด", match: (p) => p.stock! > 0 && p.stock! <= LOW },
  { key: "out", label: "หมด", match: (p) => p.stock === 0 },
  { key: "cat", label: "🐱 แมว", match: (p) => p.pet !== "dog" },
  { key: "dog", label: "🐶 หมา", match: (p) => p.pet !== "cat" },
];

function level(stock: number) {
  if (stock === 0) return { bar: "bg-error-500", text: "text-error-600", label: "หมด" };
  if (stock <= LOW) return { bar: "bg-warning-500", text: "text-warning-600", label: "ใกล้หมด" };
  return { bar: "bg-success-500", text: "text-success-600", label: "พอ" };
}

export default function InventoryItems() {
  const [items, setItems] = useState<Product[] | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState("all");
  const initialized = useRef(false);
  const row = useRef<HTMLUListElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  // the wheel scrolls a row sideways while it can move that way, then hands back to the page (needs a non-passive listener)
  useEffect(() => {
    const els = [chips.current, row.current].filter((e) => e !== null) as HTMLElement[];
    const onWheel = (e: WheelEvent) => {
      const el = e.currentTarget as HTMLElement;
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; // trackpad sideways swipe already works
      const max = el.scrollWidth - el.clientWidth;
      if ((e.deltaY > 0 && el.scrollLeft >= max - 1) || (e.deltaY < 0 && el.scrollLeft <= 0)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    els.forEach((el) => el.addEventListener("wheel", onWheel, { passive: false }));
    return () => els.forEach((el) => el.removeEventListener("wheel", onWheel));
  }, [items, error]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    getProducts()
      .then((r) => {
        if (!r.success) throw new Error(r.message);
        // only products whose stock is counted, lowest first
        setItems((r.data ?? []).filter((p) => p.stock !== null).sort((a, b) => a.stock! - b.stock!));
      })
      .catch(() => setError(true));
  }, []);

  const match = FILTERS.find((f) => f.key === filter)!.match;
  const shown = (items ?? []).filter(match);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03] sm:p-6">
      {/* phone: title + link, chips below · md+: title | chips › | link on one row (like the reference) */}
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">สต็อกสินค้า</h2>
        <Link
          to="/jaonaichan/products"
          className="ml-auto flex items-center gap-1 text-theme-sm font-medium text-brand-500 hover:underline md:order-last"
        >
          ดูทั้งหมด
          <AngleRightIcon className="size-4 [&_path]:stroke-current" aria-hidden="true" />
        </Link>
        <div className="flex w-full items-center gap-1 md:w-auto md:min-w-0 md:flex-1">
          <div ref={chips} className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                aria-pressed={filter === f.key}
                className={`h-10 shrink-0 rounded-full px-4 text-theme-sm font-medium focus-visible:outline-2 focus-visible:outline-brand-500 sm:h-8 ${
                  filter === f.key
                    ? "bg-gray-800 text-white dark:bg-white dark:text-gray-900"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.05] dark:text-gray-300 dark:hover:bg-white/[0.08]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => chips.current?.scrollBy({ left: chips.current.clientWidth * 0.8, behavior: "smooth" })}
            aria-label="ดูตัวกรองเพิ่ม"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-gray-300 dark:hover:bg-white/[0.05] sm:h-8 sm:w-8"
          >
            <AngleRightIcon className="size-5 [&_path]:stroke-current" />
          </button>
        </div>
      </div>

      {error ? (
        <p className="py-8 text-center text-sm text-gray-400">โหลดสต็อกไม่สำเร็จ</p>
      ) : items === null ? (
        <p className="py-8 text-center text-sm text-gray-400">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-400">ไม่มีสินค้าในกลุ่มนี้</p>
      ) : (
        <ul
          ref={row}
          // w-0 min-w-full: the row must not widen AppLayout (its xl:flex main has no min-w-0)
          className="no-scrollbar -mx-4 flex w-0 min-w-full gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          {shown.map((p) => {
            const l = level(p.stock!);
            return (
              <li key={p.id} className="w-60 shrink-0">
                <Link
                  to={`/jaonaichan/products/${p.id}`}
                  className="flex h-full gap-3 rounded-xl border border-gray-100 p-3 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-gray-800 dark:hover:bg-white/[0.03]"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 dark:bg-white/[0.05]">
                    {p.thumb ? (
                      <img src={p.thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : p.pet === "dog" ? (
                      <DogIcon className="text-2xl" />
                    ) : (
                      <CatIcon className="text-2xl" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-theme-sm font-medium text-gray-800 dark:text-white/90">{p.name}</span>
                    <span className="block truncate text-theme-xs text-gray-400">{p.code ? `SKU: ${p.code}` : "ไม่มี SKU"}</span>
                    <span className="mt-1 flex items-center justify-between text-theme-xs">
                      <span className="font-semibold text-gray-800 dark:text-white/90">เหลือ {p.stock!.toLocaleString()}</span>
                      <span className={`font-medium ${l.text}`}>{l.label}</span>
                    </span>
                    <span className={`mt-1 block h-1.5 rounded-full ${l.bar}`} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
