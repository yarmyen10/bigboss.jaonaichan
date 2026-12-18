import { useSyncExternalStore } from "react";

/** true from `px` wide up; follows the window. Use the Tailwind breakpoint value (md = 768) so JS and `md:` classes agree. */
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    cb => { const m = window.matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(query).matches,
  );
}
