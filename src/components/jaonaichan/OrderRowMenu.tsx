import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { OrderListRow } from "../../interfaces/order.jaonaichan";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { DropdownItem } from "../ui/dropdown/DropdownItem";
import { BoxCubeIcon, MoreDotIcon } from "../../icons";
import { formatOrderNo } from "../../utils/orderNo";

const PACK_READY = new Set(["paid-2", "paid-1"]);
const PACKED_STATUSES = new Set(["packed", "wait-tracking", "tracked", "wait-shipping", "shipped"]);
const packable = (o: OrderListRow) => !o.nothing_to_ship && ((PACK_READY.has(o.status) && (o.status !== "paid-1" || !!o.is_rts)) || PACKED_STATUSES.has(o.status));

export interface OrderRowActions {
  onView: (o: OrderListRow) => void;
  onInvoice: (o: OrderListRow) => void;
  onUpdateStatus: (o: OrderListRow) => void;
  onPack: (o: OrderListRow) => void;
  onEditBill: (o: OrderListRow) => void;   // ✎ Edit Bill (business-rules §5A): the drawer opens in edit mode
}

type Open = { row: OrderListRow; anchor: HTMLElement; top: number; right: number };
const place = (anchor: HTMLElement) => { const r = anchor.getBoundingClientRect(); return { top: r.bottom, right: window.innerWidth - r.right }; };

/**
 * The ⋯ row menu of the order list (table row and phone card share it). One menu is open at a time:
 * render `portal` once next to the list and put <OrderRowMenuButton> in every row.
 */
export function useOrderRowMenu(actions: OrderRowActions) {
  const [menu, setMenu] = useState<Open | null>(null);

  // the menu is fixed (a scroll box around the list would clip it): follow its button while the page or a box scrolls, or the window resizes
  const open = menu !== null;
  useEffect(() => {
    if (!open) return;
    const follow = () => setMenu(m => (m ? { ...m, ...place(m.anchor) } : m));
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => { window.removeEventListener("scroll", follow, true); window.removeEventListener("resize", follow); };
  }, [open]);

  const toggle = (row: OrderListRow, anchor: HTMLElement) => setMenu(menu?.row.id === row.id ? null : { row, anchor, ...place(anchor) });

  const itemClass = "flex w-full rounded-lg font-normal text-left text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300";
  const portal = menu && createPortal(
    <div style={{ position: "fixed", top: menu.top, right: menu.right, zIndex: 9999 }} role="menu">
      <Dropdown isOpen onClose={() => setMenu(null)} className="w-56 p-2">
        {[
          { label: "View Order", run: actions.onView },
          { label: "Invoice", run: actions.onInvoice },
          ...(menu.row.status === "merged" ? [] : [{ label: "Update Status", run: actions.onUpdateStatus }]),   // a merged order takes no status change
        ].map(item => (
          <DropdownItem key={item.label} onItemClick={() => { setMenu(null); item.run(menu.row); }} className={itemClass}>
            {item.label}
          </DropdownItem>
        ))}
        {menu.row.status === "merged" ? null : menu.row.list.can_edit ? (
          <DropdownItem onItemClick={() => { setMenu(null); actions.onEditBill(menu.row); }} className={itemClass}>
            ✎ Edit Bill
          </DropdownItem>
        ) : (
          <button type="button" disabled aria-describedby="row-edit-why" className="flex w-full flex-col rounded-lg px-4 py-2 text-left text-sm text-gray-400 dark:text-gray-500">
            ✎ Edit Bill
            <span id="row-edit-why" className="text-theme-xs">{menu.row.list.edit_block_reason}</span>
          </button>
        )}
        {packable(menu.row) && (
          <DropdownItem
            onItemClick={() => { setMenu(null); actions.onPack(menu.row); }}
            className="flex w-full items-center gap-2 rounded-lg font-normal text-left text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-300"
          >
            <BoxCubeIcon className="size-4 shrink-0" />
            {PACKED_STATUSES.has(menu.row.status) ? "View Pack" : "Pack Order"}
          </DropdownItem>
        )}
      </Dropdown>
    </div>,
    document.body
  );

  return { menu, toggle, portal };
}

/** The ⋯ button of a row (40px; `size` = a Tailwind size class for a bigger touch target); it never reaches the row's own click (which opens the drawer). */
export function OrderRowMenuButton({ row, menu, toggle, size = "size-10" }: { row: OrderListRow; size?: string } & Pick<ReturnType<typeof useOrderRowMenu>, "menu" | "toggle">) {
  return (
    <button
      type="button"
      className={`dropdown-toggle inline-flex ${size} items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-gray-300`}
      aria-label={`เมนู ${formatOrderNo(row.id)}`}
      title="Actions"
      aria-haspopup="menu"
      aria-expanded={menu?.row.id === row.id}
      onClick={e => { e.stopPropagation(); toggle(row, e.currentTarget); }}
    >
      <MoreDotIcon className="size-6 rotate-90" aria-hidden="true" />
    </button>
  );
}
