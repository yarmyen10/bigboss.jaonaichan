export type PoTab = "orders" | "export";

const TABS: { id: PoTab; label: string }[] = [
  { id: "orders", label: "1. Order quantities" },
  { id: "export", label: "2. PO & Export" },
];

// The two parts of the Purchase Order page. Same look as the other tab bars (a line under the chosen one); it scrolls sideways before it ever overflows the page.
export default function PoTabs({ tab, onChange }: { tab: PoTab; onChange: (tab: PoTab) => void }) {
  return (
    <div role="tablist" aria-label="Purchase Order" className="mb-6 flex overflow-x-auto border-b border-gray-200 dark:border-gray-800">
      {TABS.map(t => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          onClick={() => onChange(t.id)}
          className={`h-11 shrink-0 whitespace-nowrap border-b-2 px-4 text-sm font-medium transition-colors ${
            tab === t.id
              ? "border-brand-500 text-brand-600 dark:text-brand-400"
              : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
