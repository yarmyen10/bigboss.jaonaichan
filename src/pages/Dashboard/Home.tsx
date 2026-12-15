import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import InventoryItems from "../../components/jaonaichan/InventoryItems";
import PageMeta from "../../components/common/PageMeta";
import { getDashboardStats } from "../../services/jaonaichan";
import type { DashboardStats } from "../../interfaces/dashboard.jaonaichan";

// Pins sit on spots (same x/y = one pin that flips between them) of /images/overview/warehouse.webp (2000×1125); x/y are % of the image.
const PINS = [
  { label: "รอชำระ", statuses: ["waiting-transfer", "pending-payment-1", "pending-payment-2"], x: 61, y: 29, dot: "bg-warning-500" },
  { label: "รอตรวจสลิป", statuses: ["wait-verify-1", "wait-verify-2"], x: 61, y: 29, dot: "bg-blue-light-500" },
  { label: "พักไว้", statuses: ["on-hold"], hideZero: true, x: 71, y: 52, dot: "bg-gray-500" },
  { label: "รอแพ็ก", statuses: ["paid-2", "paid-1-rts"], x: 49, y: 53, dot: "bg-brand-500" },
  { label: "รอเลขพัสดุ", statuses: ["packed", "wait-tracking"], x: 49, y: 53, dot: "bg-theme-purple-500" },
  { label: "รอส่ง", statuses: ["tracked", "wait-shipping"], x: 73, y: 76, dot: "bg-success-500" },
];

type Pin = (typeof PINS)[number];
const glass = "rounded-2xl border border-gray-200 bg-white/80 shadow-theme-md backdrop-blur-md dark:border-gray-700 dark:bg-gray-900/80";
const baht = (n: number) => `฿${Math.round(n).toLocaleString()}`;

export default function Home() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    getDashboardStats()
      .then(setStats)
      .finally(() => setLoading(false));
  }, []);

  const m = stats?.metrics;
  // paid-1-rts: not a WC status, the API counts RTS paid-1 orders apart from pre-orders waiting for stock
  const breakdown: Record<string, number> = { ...stats?.status_breakdown, "paid-1-rts": stats?.rts_paid ?? 0 };
  const count = (statuses: string[]) => statuses.reduce((s, k) => s + (breakdown[k] ?? 0), 0);
  // hideZero pins (rare statuses) show up only when something is waiting there
  const pins = PINS.filter((p) => !(p.hideZero && !loading && count(p.statuses) === 0));
  const spots = Object.values(
    pins.reduce<Record<string, Pin[]>>((acc, p) => ((acc[`${p.x},${p.y}`] ??= []).push(p), acc), {}),
  );
  const change = m && m.last_month_revenue > 0
    ? ((m.this_month_revenue - m.last_month_revenue) / m.last_month_revenue) * 100
    : null;
  const show = (v: number | undefined, f: (n: number) => string = (n) => n.toLocaleString()) =>
    loading || v === undefined ? "…" : f(v);

  const kpis = [
    { label: "ยอดขายวันนี้", value: show(m?.today_revenue, baht) },
    { label: "ออเดอร์เดือนนี้", value: show(m?.this_month_orders) },
    { label: "ลูกค้าทั้งหมด", value: show(m?.total_customers) },
    { label: "ออเดอร์ทั้งหมด", value: show(m?.total_orders) },
  ];

  return (
    <>
      <PageMeta title="Overview | BigBoss Admin" description="BigBoss admin overview" />
      <div className="space-y-6">
        <section className="relative overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
          <div className="space-y-4 p-4 sm:p-6 xl:absolute xl:left-0 xl:top-0 xl:z-10 xl:w-96">
            <div>
              <p className="text-theme-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Overview</p>
              <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">ภาพรวมร้านเจ้านายฉ๊านนน</h1>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {kpis.map((k) => (
                <div key={k.label} className={`${glass} p-3`}>
                  <p className="text-theme-xs text-gray-500 dark:text-gray-400">{k.label}</p>
                  <p className="text-lg font-semibold text-gray-800 dark:text-white/90">{k.value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <img
              src="/images/overview/warehouse.webp"
              alt="ภาพจำลองโกดังและห้องแพ็กของร้าน"
              className="block h-auto w-full dark:brightness-90"
              width={2000}
              height={1125}
            />
            {spots.map((rows) => {
              const flips = rows.length > 1;
              return (
                <Link
                  key={rows[0].label}
                  to="/order-jaonaichan"
                  className={`${glass} group absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 text-theme-xs font-medium text-gray-800 hover:bg-white dark:text-white/90 dark:hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-brand-500 sm:px-3`}
                  style={{ left: `${rows[0].x}%`, top: `${rows[0].y}%` }}
                  aria-label={rows.map((p) => `${p.label} ${count(p.statuses)} ออเดอร์`).join(", ")}
                >
                  {/* flipping pin: one row visible, slides every 3s; paused on hover/focus; reduced-motion shows all rows */}
                  <span className={`block ${flips ? "motion-safe:h-5 motion-safe:overflow-hidden" : ""}`}>
                    <span className={`block ${flips ? "motion-safe:animate-pin-flip group-hover:[animation-play-state:paused] group-focus-visible:[animation-play-state:paused]" : ""}`}>
                      {rows.map((p) => (
                        <span key={p.label} className="flex h-5 items-center gap-1 sm:gap-2">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${p.dot}`} />
                          <span className="hidden sm:inline">{p.label}</span>
                          <span className="ml-auto font-semibold">{loading ? "…" : count(p.statuses)}</span>
                        </span>
                      ))}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>

          <ul className="grid grid-cols-2 gap-2 px-4 sm:hidden">
            {pins.map((p) => (
              <li key={p.label} className="flex items-center gap-2 text-theme-xs text-gray-500 dark:text-gray-400">
                <span className={`h-2 w-2 shrink-0 rounded-full ${p.dot}`} />
                <span className="truncate">{p.label}</span>
                <span className="ml-auto font-semibold text-gray-800 dark:text-white/90">{loading ? "…" : count(p.statuses)}</span>
              </li>
            ))}
          </ul>

          <div className={`m-4 p-4 sm:m-6 xl:absolute xl:right-0 xl:top-0 xl:w-64 ${glass}`}>
            <p className="text-theme-xs text-gray-500 dark:text-gray-400">ยอดขายเดือนนี้</p>
            <p className="text-2xl font-semibold text-gray-800 dark:text-white/90">{show(m?.this_month_revenue, baht)}</p>
            {change !== null && (
              <p className={`text-theme-xs font-medium ${change >= 0 ? "text-success-600" : "text-error-600"}`}>
                {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)}% จากเดือนก่อน
              </p>
            )}
          </div>
        </section>

        <InventoryItems />
      </div>
    </>
  );
}
