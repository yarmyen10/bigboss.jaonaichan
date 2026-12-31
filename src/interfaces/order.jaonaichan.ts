// =============================================================================
// Shared primitives
// =============================================================================

import type { Bill2Gift, Bill2Reward } from './bill2.jaonaichan'
import type { InvoiceLineItem } from './invoice.jaonaichan'

export type BillStatus = 'pending' | 'submitted' | 'paid' | 'cancelled' | 'draft' | 'no-payment' // no-payment = a published Thai bill of 0 or less
export type OrderStatus = string // wc statuses e.g. 'processing' | 'completed' | 'on-hold' | ...

export interface Pagination {
    page: number
    per_page: number
    total: number
    total_pages: number
}

// =============================================================================
// Sub-objects
// =============================================================================

export interface Customer {
    id: number
    username?: string | null
    name: string
    email: string
    phone: string
}

export interface Billing {
    address: string
}

export interface Shipping {
    name: string
    phone: string
    address: string
    tracking?: { carrier: string; number: string }[]
}

/** bill1 / bill2 — full version (มี paid_at) */
export interface Bill {
    status: BillStatus
    amount: number
    paid_at: string | null
    unit_prices?: Record<number, number>
    unit_prices_id?: string | null
    china_shipping?: number
    import_fee?: number
    /** china_shipping / import_fee broken down by product: {product_id: amount} */
    china_shipping_by_product?: Record<number, number>
    import_fee_by_product?: Record<number, number>
    local_shipping?: number
    extra_shipping_by_product?: Record<number, number>
    published_at?: string
    /** bill 2, by order item: pieces shipped / held / refunded (price = per refunded piece) */
    lines?: Record<number, { ship: number; hold: number; refund: number; reason: string; price: number }>
    /** bill 2: pieces an earlier round ("25") held back (paid: see feesPaid), bought in order `no`. Line totals; in amount, china_shipping, import_fee and refund, not in the maps by item. */
    carry?: { item_id: number; no: string; from: string; name: string; ship: number; hold: number; refund: number; reason: string; price: number; china: number; import: number; extraItems: number; extraShipping: number; paid?: number }[]
    /** bill 2: money for the refunded pieces, already taken off amount */
    refund?: number
    /** bill 2: pieces refunded or held back after it was paid, by order item, and what the shop owes for the refunded ones; in no other number (absent on an older server) */
    after?: { amount: number; lines: Record<number, { refund: number; hold?: number; reason: string; each: number }> }
    /** bill 2: discounts, already taken off amount, and free Thai shipping (absent on an older server) */
    rewards?: Bill2Reward[]
    /** bill 2: the gifts of rewards and those of earlier orders that go with it (absent on an older server) */
    gifts?: Bill2Gift[]
    /** this order's Bill 2 is the merge's bill: Bill 2 Unit Prices must not price it (absent on an older server = false) */
    merged?: boolean
}

/** bill1 / bill2 — summary version (ไม่มี paid_at) ใช้ใน bulk / flat */
export interface BillSummary {
    status: BillStatus
    amount: number
    unit_prices?: Record<number, number>
    unit_prices_id?: string | null
    china_shipping?: number
    import_fee?: number
    china_shipping_by_product?: Record<number, number>
    import_fee_by_product?: Record<number, number>
    local_shipping?: number
    extra_shipping_by_product?: Record<number, number>
}

// =============================================================================
// Product
// =============================================================================

export interface ProductImage {
    thumbnail: string | null
    medium: string | null
    large?: string | null   // GET /orders/{id} items: the drawer's lightbox
    full: string | null
}

export interface ProductAttribute {
    name: string
    values: string[]
}

export interface ProductCategoryTerm {
    id: number
    name: string
    parent_id: number
    parent_name: string
}

export interface OrderItemProduct {
    id: number
    type: string
    name: string
    sku: string
    variation?: OrderItemVariation[]
    price: number
    regular_price: number
    sale_price: number
    stock: number | null
    stock_status: string
    categories: string[]
    /** the PARENT product (a variation's id/name differ); categories above are the parent's too */
    parent_id?: number
    parent_name?: string
    category_terms?: ProductCategoryTerm[]
    tags: string[]
    attributes: ProductAttribute[]
    permalink: string
    image: ProductImage
}

// =============================================================================
// Order Item
// =============================================================================

export interface OrderItemVariation {
    key: string
    value: string
}

export interface OrderItem {
    item_id: number
    name: string
    quantity: number
    unit_price: number
    subtotal: number
    total: number
    discount: number
    variation: OrderItemVariation[]
    product: OrderItemProduct
    /** main order of a merge: the order this item came from ("+ จาก ORD-…"); null for its own items */
    from_order_id?: number | null
    from_order_no?: string | null
}

// =============================================================================
// Order  (แกนหลัก — ตรงกับ format_order())
// =============================================================================

export interface Order {
    id: number
    number: string
    status: OrderStatus
    total: number
    currency: string
    date: string
    date_modified?: string
    payment_method: string
    customer: Customer
    billing: Billing
    shipping: Shipping
    bill1: Bill
    bill2: Bill
    items?: OrderItem[] // มีเฉพาะ GET /orders/{id} (with_items = true)
    invoice_items?: InvoiceLineItem[]
    is_rts?: boolean
    linked_rts_order_id?: number | null
    parent_order_id?: number | null
    lot_id?: number | null
    /** paid extra Thai bill (pieces an earlier round held back): pack = pieces to scan, track = scanned, no tracking number yet. The order keeps its status. */
    extra_pack?: 'pack' | 'track' | null
    extra_pack_since?: string | null
    /** every piece was refunded or held back after bill 2 was paid: not in the pack queue, whatever the status */
    nothing_to_ship?: boolean
}

// =============================================================================
// GET /orders
// =============================================================================

export interface OrderListResponse {
    data: Order[]
    pagination: Pagination
}

// =============================================================================
// GET /orders/list  (Order Management: filtering, sorting, paging and tab counts done by the server)
// =============================================================================

export type OrderTab = 'all' | 'unpaid' | 'paid'
export type OrderDateType = 'created' | 'paid' | 'cancelled'
export type OrderSortKey = 'id' | 'type' | 'date' | 'customer' | 'status' | 'total' | 'progress'
export type OrderSortDir = 'asc' | 'desc'

/** What the list adds to a format_order() row. Money is the sum of the bills in effect (a never-started bill 2 is not in it). */
export interface OrderListMeta {
    group: string                 // display group key (orderStatus.jaonaichan.ts STATUS_DISPLAY_GROUPS) or the raw status
    tab: 'unpaid' | 'paid' | null // null = only in All (Cancelled …)
    progress: number              // 0-100, business-rules §1
    round: string | null          // pre-order round ("26"), null for RTS
    total_amount: number
    paid_amount: number
    outstanding: number
    bills_paid: number
    bills_total: number           // 1 for RTS, 2 for pre-order
    bill2_status: string          // raw _bill2_status ('' = bill 2 not started)
    paid_at: string | null        // latest bill paid date
    cancelled_at: string | null
    can_restore: boolean          // the "↺ กู้คืน" link next to a Cancelled status
    status_before_cancel: string | null // raw status a restore goes back to (only when can_restore)
    merge?: OrderMergeInfo | null // main order of a merge (Merge Bills, card #67), else null
    merged_into?: { id: number; no: string } | null // this order was merged into that one (status "merged")
    refund?: { amount: number; state: 'bank' | 'ready' } | null // what the shop still has to transfer back; bank = no account to send it to yet
    can_edit: boolean             // Edit Bill (business-rules §5A), decided by the server (POST /orders/{id}/edit-bill checks again)
    edit_block_reason: string | null // why not, for the disabled "✎ Edit Bill"
    edited: boolean               // the "✎ แก้ไขแล้ว" badge
}

export interface OrderListRow extends Order {
    list: OrderListMeta
}

export interface OrderManagementResponse {
    data: OrderListRow[]
    pagination: Pagination
    counts: Record<OrderTab, number>
}

export interface OrderExportResponse {
    filename: string
    count: number
    csv: string // starts with a UTF-8 BOM
}

// =============================================================================
// GET /orders/{id}
// =============================================================================

/** state of one bill as the server reads it (Orders_List_API::bill_state); offset = a merged bill covered by shipping already paid ("หักแล้ว", not money paid); no-payment = a published Thai bill of 0 or less */
export type OrderBillState = 'paid' | 'verify' | 'pending' | 'draft' | 'none' | 'cancelled' | 'offset' | 'no-payment'

/** detail.merge / list.merge: the main order of a merge (Merge_Write_API::info) */
export interface OrderMergeInfo {
    group_size: number            // the main order + the orders merged into it
    sources: { id: number; no: string }[]
    merged_at: string
    merged_by: string
    unpaid_sum: number
    duplicate_shipping: number    // positive = not charged twice, negative = shipping added after the merge
    collect: number
    refund: number
    refund_due: number            // refund not yet recorded as paid back
    refund_done_at: string | null
    can_unmerge: boolean
    unmerge_block_reason: string | null
}

/** one line of detail.bill_lines: every bill with its label, the ones a merge brought along too (Merge_Write_API::lines) */
export interface OrderBillLine {
    label: string
    n: number
    state: OrderBillState
    amount: number
    paid_at: string | null
    note: string
    order_id: number
    slip: { order_id: number; bill: number } | null // where JaiPay keeps the slip: GET /slip/{order_id}/{bill}
}

/** detail.extras: a Thai bill for pieces an earlier round held back, issued on the order they were bought in (Extra_Bill_API::brief) */
export interface OrderExtraBill {
    n: number                     // 101, 102 … also its slip number: GET /slip/{order_id}/{n}
    name: string                  // "บิลไทยเพิ่มเติม (รอบ 26)"
    from: string                  // the round the pieces were held back in
    state: OrderBillState
    amount: number
    paid_at: string | null
    sent_at: string | null
    recalled: boolean             // taken back while its slip was being checked
    gifts?: { reason: string; qty: number }[]   // of earlier orders, that go with it (absent on an older server)
    slip: boolean
}

/** Money the shop owes the customer, or has transferred (Refunds_API, card #89): detail.refunds and the "รอคืนเงิน" tab */
export interface OrderRefund {
    key: string                   // "bill2:0": what it comes from + how many transfers of that came before; sent back when it is recorded
    state: 'bank' | 'ready' | 'done' // no account yet · ready to transfer · transferred
    amount: number
    cause: string
    account: { bank: string; no: string | null; name: string; version: string } | null // digits only (null = cannot be read any more); a transferred one keeps the account it went to
    by: string                    // who recorded the transfer
    at: string | null             // when, site time
}

/** GET /orders/refunds */
export interface OrderRefundRow extends OrderRefund {
    order_id: number
    no: string
    username: string
    name: string
    rts: boolean
    round: string | null
    link?: string | null          // the customer's bill page, where he enters the account; null = the order has no customer to log in (absent on an older server)
}

/** The order drawer's summary line (business-rules §4): one coloured box */
export type OrderSummaryBoxKind = 'due' | 'verify' | 'paid' | 'draft' | 'wait-bill2' | 'cancelled' | 'refund'

export interface OrderHistoryEntry {
    id: number                    // order note id; 0 = the order's creation
    date: string | null           // "Y-m-d H:i:s", site time
    by: string                    // "ระบบ" for system notes, else who added the note
    text: string
    customer_note: boolean
}

/** What GET /orders/{id} adds for the drawer. Money = the bills in effect (same helper as the list). */
export interface OrderDetailMeta {
    group: string
    progress: number
    round: string | null
    cancelled_at: string | null
    customer_sees: string         // the status name on the customer's own order page
    bills: { n: 1 | 2; state: OrderBillState; amount: number; paid_at: string | null; note: string }[] // note: "ส่วนลด ฿26 (10%)" / "ปรับยอด −฿5 · …"
    total_amount: number
    paid_amount: number
    outstanding: number
    box: { kind: OrderSummaryBoxKind; amount: number | null }
    refunds?: OrderRefund[]       // absent on an older server
    history: OrderHistoryEntry[]  // newest first
    bill_lines?: OrderBillLine[]
    extras?: OrderExtraBill[]
    merge?: OrderMergeInfo | null
    merged_into?: { id: number; no: string } | null
    cancel_block_reason?: string | null // set on the main order of a merge, and while there is an extra Thai bill
    can_cancel: boolean           // business-rules §5, decided by the server (POST /orders/{id}/cancel checks again)
    can_restore: boolean          // cancelled from this page, so the status before it is known
    status_before_cancel: string | null
    can_edit: boolean
    edit_block_reason: string | null
    edited: boolean
    edit: OrderEditState
}

// =============================================================================
// Edit Bill (business-rules §5A) — GET /orders/{id} detail.edit · POST /orders/{id}/edit-bill · GET /orders/{id}/edit-products
// =============================================================================

export type OrderDiscountType = 'baht' | 'percent'

export interface OrderAdjustment {
    amount: number                // + adds to the bill, − takes off
    reason: string
}

/** What the drawer's edit mode starts from. mode null = not editable (detail.edit_block_reason says why). */
export interface OrderEditState {
    mode: 'items' | 'bill2' | null // items = Bill 1 / RTS bill (products, discount, shipping, adjustment) · bill2 = adjustment only
    version: string               // sent back on save; a changed order answers 409
    bill: 'Bill 1' | 'Bill 2'
    total?: number                // the bill as it is now
    goods?: number
    discount?: { type: OrderDiscountType; value: number; note: string; amount: number }
    shipping?: number | null      // RTS only; null = the bill has no shipping field (pre-order Bill 1)
    adjustment?: OrderAdjustment
    other_fees?: number           // fee lines not made by Edit Bill, kept as they are
    stock_reduced?: boolean       // the order's stock was already taken: its own qty counts as available
    reduced?: Record<string, number> // item id → qty already taken from stock
    rts_shipping?: { cost: number; free_min: number } | null // the RTS shipping rule (free-shipping hint)
    bill2_base?: number           // bill2: the Unit Prices amount, before the adjustment
}

export interface OrderEditItem {
    item_id?: number              // a row already on the order
    product_id?: number           // a row added now
    qty: number
    unit_price: number
}

export interface OrderEditRequest {
    version: string
    dry_run?: boolean
    items?: OrderEditItem[]       // the whole new list
    discount?: { type: OrderDiscountType; value: number; note?: string }
    shipping?: number
    adjustment?: OrderAdjustment
}

export type OrderEditFailure = { success: false; code: string; message: string } // 400 refused input · 409 not editable / stale
export type OrderEditDryRun = { success: true; bill: string; old_total: number; new_total: number; changes: string[] }
export type OrderEditSaved = OrderDetailResponse & { changes: string[] }

export interface OrderEditProduct {
    product_id: number
    name: string
    price: number
    stock: number | null          // null = stock not managed
    image: string | null
}

/** POST /orders/{id}/restore: an item that went short of stock (the bill is restored anyway) */
export interface OrderStockWarning {
    name: string
    needed: number
    available: number
}

/** POST /orders/{id}/cancel | /restore → the GET /orders/{id} shape + warnings; a refusal is { success: false, message } (HTTP 409) */
export type OrderBillActionResponse =
    | (OrderDetailResponse & { warnings: OrderStockWarning[] })
    | { success: false; message: string }

export type OrderDetailResponse = Required<Order> & { detail?: OrderDetailMeta } // items เสมอ · detail only from GET /orders/{id}

// =============================================================================
// GET /orders/{id}/products
// =============================================================================

export interface OrderProductsResponse {
    id: number
    total: number
    bill1: Bill
    bill2: Bill
    items_summary: {
        count: number
        subtotal: number
        total_qty: number
    }
    items: OrderItem[]
}

// =============================================================================
// GET /orders/products?format=grouped
// =============================================================================

/** แต่ละ element คือ Order ที่มี items เสมอ (ไม่มี billing / payment_method) */
export interface OrderGrouped {
    id: number
    number: string
    status: OrderStatus
    total: number
    currency: string
    date: string
    customer: Customer
    bill1: Bill
    bill2: Bill
    items: OrderItem[]
}

export interface OrderProductsGroupedResponse {
    format: 'grouped'
    status: OrderStatus
    data: OrderGrouped[]
    pagination: Pagination
}

// =============================================================================
// GET /orders/products?format=flat
// =============================================================================

/** OrderItem + order reference fields */
export interface OrderProductsFlatItem extends OrderItem {
    id: number
    number: string
    status: OrderStatus
    date: string
    bill1: Pick<Bill, 'status'>
    bill2: Pick<Bill, 'status'>
}

export interface OrderProductsFlatResponse {
    format: 'flat'
    status: OrderStatus
    data: OrderProductsFlatItem[]
    pagination: Pagination
}

// =============================================================================
// GET /orders/products?format=grouped|flat  (union helper)
// =============================================================================

export type OrderProductsByStatusResponse =
    | OrderProductsGroupedResponse
    | OrderProductsFlatResponse

// =============================================================================
// GET /orders/products/bulk
// =============================================================================

// PATCH responses
// =============================================================================

export interface PatchStatusResponse {
    success: true
    message: string
    data: Order
}

export interface PatchNoteResponse {
    success: true
    message: string
    note_id: number
}

export interface PatchCustomerResponse {
    success: true
    message: string
    updated: string[]
    data: Order
}

// =============================================================================
// Error responses
// =============================================================================

export interface ApiErrorResponse {
    success: false
    message: string
    valid_statuses?: string[]
}

// =============================================================================
// Merge Bills (card #67) — GET /merge/candidates · POST /merge/preview (read only)
// =============================================================================

/** one order as the Merge Bills tables show it (server: Merge_API::row) */
export interface MergeOrderRow {
    id: number
    no: string                        // "ORD-008889"
    date: string | null               // "Y-m-d H:i:s"
    status: string                    // real WC status
    label: string                     // display group name ("Pending Payment")
    rts: boolean
    round: string | null
    stage: 'RTS' | 'B1' | 'B2'
    bill: 'Bill 1' | 'Bill 2' | null  // null for RTS
    total: number
    outstanding: number
    progress: number
    bills_paid: number
    bills_total: number
    eligible: boolean
    reason: string | null             // why it cannot be ticked
}

export interface MergeCustomer {
    username: string
    name: string
    phone: string
    orders_count: number
    eligible_count: number
    due: number
    suggested: number[]               // ids to pre-tick on the first expand
    orders: MergeOrderRow[]
}

export interface MergeCandidatesResponse {
    count: number                     // customers (the tab number)
    customers: MergeCustomer[]
}

export interface MergePreviewItem { item_id: number; product_id: number; name: string; qty: number; total: number }

export interface MergePreviewSettings { shipping_cost: number; free_min: number }

/** POST /merge/preview when the server could read every order; ok = false → `block` says why (nothing below `settings` is sent then) */
export interface MergePreview {
    ok: boolean
    block: string | null
    orders: (MergeOrderRow & { items: MergePreviewItem[] })[]
    targets: number[]                 // orders that may be the main order
    default_target: number | null
    target_id: number | null
    settings: MergePreviewSettings
    unpaid?: { order_id: number; no: string; bill: 1 | 2; amount: number }[]
    unpaid_sum?: number
    rts_goods?: number
    new_shipping?: number | null
    duplicate_shipping?: number
    collect?: number
    refund?: number
    result?: 'collect' | 'refund' | 'paid'
    target_stage?: 'RTS' | 'B1' | 'B2'
    target_status?: string
}

/** one main order of GET /merge/history (round 4): a merge that is still in force */
export interface MergeHistoryOrder {
    id: number
    no: string
    username: string
    name: string
    rts: boolean
    round: string | null              // null for RTS
    status: string
    label: string                     // display name, like MergeOrderRow.label
    sources: { id: number; no: string }[]
    merged_at: string
    merged_by: string
    collect: number                   // latest merged bill total (0 = nothing to collect)
    collect_paid: boolean
    refund: number                    // 0 = no refund
    refund_done_at: string | null     // null = not recorded yet
}

export interface MergeHistoryResponse {
    count: number
    orders: MergeHistoryOrder[]
}

/** 400 / 404 */
export interface MergeFailure { success: false; code: string; message: string }

/**
 * What POST /merge and POST /merge/{id}/unmerge came to. refused = the server answered and wrote nothing (400 · 404 · 409 blocked / changed / cannot_unmerge · 503 busy · 500 merge_failed);
 * unknown = no readable answer (network error, timeout): the merge may or may not have happened.
 */
export type MergeWriteResult =
    | { kind: 'done'; order: OrderDetailResponse & { warnings: OrderStockWarning[] } }
    | { kind: 'refused'; code: string; message: string }
    | { kind: 'unknown' }