import { apiFetch, apiRequest } from "../api/client";
import { MergeCandidatesResponse, MergeFailure, MergeHistoryResponse, MergePreview, MergeWriteResult, OrderBillActionResponse, OrderDateType, OrderDetailResponse, OrderEditDryRun, OrderEditFailure, OrderEditProduct, OrderEditRequest, OrderEditSaved, OrderExportResponse, OrderListResponse, OrderManagementResponse, OrderProductsBulkResponse, OrderStockWarning, OrderSortDir, OrderSortKey, OrderTab, PatchBillResponse } from "../interfaces/order.jaonaichan";
import type { DashboardStats } from '../interfaces/dashboard.jaonaichan';
import { PatchProfilePayload, PatchProfileResponse, UserProfile } from "../interfaces/profile.jaonaichan";
import type { InvoiceLineItem } from "../interfaces/invoice.jaonaichan";
import type { Banner, BannerListResponse, BannerSettings, BannerUploadResponse } from "../interfaces/banner.jaonaichan";
import type {
    ProductDeleteResponse, ProductInput, ProductListResponse, ProductOptionsResponse, ProductRestoreResponse, ProductSaveResponse, ProductSkuCheckResponse, ProductUploadResponse,
} from "../interfaces/product.jaonaichan";
import type { Bill2Action, Bill2Refusal, Bill2Request, Bill2Result, Bill2State } from "../interfaces/bill2.jaonaichan";
import type { PoConfirmRequest, PoLinesResponse, PoSaveRequest, PoWriteResponse } from "../interfaces/purchase-order.jaonaichan";
import type { PoThumbsResponse, PoTranslationInput, PoTranslationsResponse, PoTranslationsSaveResponse } from "../interfaces/purchase-order-export.jaonaichan";
import type { ProductSettings, RoundInput, SettingsOk, SettingsRefused, SettingsResponse, SettingsRound, SettingsTag, TagMerged } from "../interfaces/product-settings.jaonaichan";

export interface GetOrdersParams {
    page?: number;
    perPage?: number;
    status?: string;
    /** exact date override — dd/mm/yyyy, takes precedence over month/year */
    createDate?: string;
    /** range start — dd/mm/yyyy, takes priority over createDate */
    createDateAfter?: string;
    /** range end — dd/mm/yyyy */
    createDateBefore?: string;
    createDateM?: number;
    createDateY?: number;
    unitPricesId?: string;
    lotId?: number;
    memberNo?: number;
    username?: string;
}

export async function getOrders(params: GetOrdersParams = {}): Promise<OrderListResponse> {
    const { page = 1, perPage = 10, status, createDate, createDateAfter, createDateBefore, createDateM, createDateY, unitPricesId, lotId, memberNo, username } = params;
    const qs = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    if (status) qs.set("status", status);
    if (unitPricesId) qs.set("unit_prices_id", unitPricesId);
    if (lotId) qs.set("lot_id", String(lotId));
    if (memberNo) qs.set("member_no", String(memberNo));
    if (username) qs.set("username", username);
    if (createDateAfter || createDateBefore) {
        if (createDateAfter) qs.set("create_date_after", createDateAfter);
        if (createDateBefore) qs.set("create_date_before", createDateBefore);
    } else if (createDate) {
        qs.set("create_date", createDate);
    } else {
        if (createDateM) qs.set("create_date_m", String(createDateM));
        if (createDateY) qs.set("create_date_y", String(createDateY));
    }
    return apiRequest(`/jaonaichan/v1/orders?${qs}`);
}

/** GET /orders/list — everything Order Management filters on; from / to are YYYY-MM-DD, both ends inclusive. */
export interface GetOrderListParams {
    tab?: OrderTab;
    q?: string;
    dateType?: OrderDateType;
    from?: string;
    to?: string;
    sort?: OrderSortKey;
    dir?: OrderSortDir;
    page?: number;
    perPage?: number;
    unitPricesId?: string;
    lotId?: number;
    /** display group keys or raw statuses */
    statuses?: string[];
    rts?: boolean;
}

function orderListQuery(p: GetOrderListParams): string {
    const qs = new URLSearchParams();
    if (p.tab && p.tab !== "all") qs.set("tab", p.tab);
    if (p.q) qs.set("q", p.q);
    if (p.from || p.to) {
        qs.set("date_type", p.dateType ?? "created");
        if (p.from) qs.set("from", p.from);
        if (p.to) qs.set("to", p.to);
    }
    if (p.sort) qs.set("sort", p.sort);
    if (p.dir) qs.set("dir", p.dir);
    if (p.page) qs.set("page", String(p.page));
    if (p.perPage) qs.set("per_page", String(p.perPage));
    if (p.unitPricesId) qs.set("unit_prices_id", p.unitPricesId);
    if (p.lotId) qs.set("lot_id", String(p.lotId));
    if (p.statuses?.length) qs.set("status", p.statuses.join(","));
    if (p.rts) qs.set("rts", "1");
    return qs.toString();
}

export async function getOrderList(params: GetOrderListParams = {}): Promise<OrderManagementResponse> {
    return apiRequest(`/jaonaichan/v1/orders/list?${orderListQuery(params)}`);
}

/** Same filters and sort, every page, as one CSV (UTF-8 BOM) — page / perPage are ignored by the server. */
export async function getOrderExport(params: GetOrderListParams = {}): Promise<OrderExportResponse> {
    return apiRequest(`/jaonaichan/v1/orders/export?${orderListQuery(params)}`);
}

export async function getOrder(id: number): Promise<OrderDetailResponse> {
    return apiRequest(`/jaonaichan/v1/orders/${id}?with_items=true`);
}

export async function deleteOrder(id: number): Promise<unknown> {
    return apiRequest(`/jaonaichan/v1/orders/${id}`, {
        method: "DELETE",
    });
}


export async function getProductsBulk(statuses = "all", page = 1, perPage = 10): Promise<any> {
    return apiRequest(`/jaonaichan/v1/orders/products/bulk?statuses=${statuses}&page=${page}&per_page=${perPage}`);
}

export interface GetProductsBulkByOrdersParams {
    orderIds: number[];
    statuses?: string;
    page?: number;
    perPage?: number;
}

export async function getBillSlipObjectUrl(orderId: number, bill: number): Promise<string | null> {
    const res = await apiFetch(`/promptpay/v1/slip/${orderId}/${bill}`);
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
}

export async function deleteSlip(orderId: number, bill: 1 | 2): Promise<unknown> {
    return apiRequest(`/promptpay/v1/slip/${orderId}/${bill}`, {
        method: "DELETE",
    });
}

export async function reVerifySlip(orderId: number, bill: 1 | 2): Promise<{ success: boolean; message: string }> {
    return apiRequest(`/promptpay/v1/re-verify/${orderId}/${bill}`, {
        method: "POST",
    });
}

export async function patchBill2(
    orderId: number,
    amount: number,
    status?: string,
    paidAt?: string,
    unitPrices?: Record<number, number>,
    unitPricesId?: string,
    // {product_id: amount} — same shape as unitPrices, so we can see which product
    // contributed how much to this order's china shipping / import fee.
    chinaShipping?: Record<number, number>,
    importFee?: Record<number, number>,
    localShipping?: number,
    extraShipping?: Record<number, number>
): Promise<PatchBillResponse> {
    return apiRequest(`/jaonaichan/v1/orders/${orderId}/bill/2`, {
        method: "PATCH",
        body: JSON.stringify({
            amount,
            ...(status && { status }),
            ...(paidAt && { paid_at: paidAt }),
            ...(unitPrices && { unit_prices: unitPrices }),
            ...(unitPricesId && { unit_prices_id: unitPricesId }),
            ...(chinaShipping && { china_shipping: chinaShipping }),
            ...(importFee && { import_fee: importFee }),
            ...(localShipping !== undefined && { local_shipping: localShipping }),
            ...(extraShipping && { extra_shipping: extraShipping }),
        }),
    });
}

/** Cancel / restore a bill (business-rules §5). The server checks the status; a refusal comes back as { success: false, message }. */
export async function postOrderBillAction(orderId: number, action: "cancel" | "restore"): Promise<OrderBillActionResponse> {
    return apiRequest(`/jaonaichan/v1/orders/${orderId}/${action}`, { method: "POST" });
}

/** Merge Bills tab (card #67, read only): customers that have a pair to merge; q = the list's search (username / name / phone / order no.). */
export async function getMergeCandidates(f: MergeFilter): Promise<MergeCandidatesResponse> {
    return apiRequest(`/jaonaichan/v1/merge/candidates?${mergeQuery(f)}`);
}

/** The list's search + date range (yyyy-mm-dd) that the Merge Bills tab follows; date_type is sent only with a date, like the list. */
export type MergeFilter = { q: string; dateType?: OrderDateType; from?: string; to?: string };
function mergeQuery(f: MergeFilter): URLSearchParams {
    const qs = new URLSearchParams({ q: f.q });
    if (f.from || f.to) {
        qs.set("date_type", f.dateType ?? "created");
        if (f.from) qs.set("from", f.from);
        if (f.to) qs.set("to", f.to);
    }
    return qs;
}

/** Merge Bills tab, รวมแล้ว: the main orders whose merge is still in force; q = the same search as the candidates. */
export async function getMergeHistory(f: MergeFilter): Promise<MergeHistoryResponse> {
    return apiRequest(`/jaonaichan/v1/merge/history?${mergeQuery(f)}`);
}

/** What merging these orders would cost (business-rules §7.4). Nothing is written. A refusal is { success: false, code, message } (400 / 404). */
export async function postMergePreview(orderIds: number[], targetId?: number): Promise<MergePreview | MergeFailure> {
    return apiRequest(`/jaonaichan/v1/merge/preview`, { method: "POST", body: JSON.stringify({ order_ids: orderIds, ...(targetId ? { target_id: targetId } : {}) }) });
}

const MERGE_WRITE_TIMEOUT_MS = 60_000;

// POST /merge, /merge/{id}/unmerge and /orders/{id}/refund-done: apiRequest hands back any JSON body, so the body decides (an order = done · { code, message } = the server refused, nothing written).
// A network error, a timeout or a body that is not JSON (a gateway page) means the result is unknown — the caller must not say "failed".
async function writeMerge(endpoint: string, body?: object): Promise<MergeWriteResult> {
    try {
        const res = await apiRequest<Partial<OrderDetailResponse & { warnings: OrderStockWarning[]; code: string; message: string }>>(endpoint, { method: "POST", body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(MERGE_WRITE_TIMEOUT_MS) });
        if (res && typeof res === "object" && "id" in res) return { kind: "done", order: res as OrderDetailResponse & { warnings: OrderStockWarning[] } };
        if (res && typeof res.message === "string") return { kind: "refused", code: String(res.code ?? ""), message: res.message };
    } catch { /* fall through */ }
    return { kind: "unknown" };
}

/** Merge these orders into targetId. expectedNet = collect − refund as the confirm dialog showed it; the server answers 409 "changed" when it is not the same now. */
export function postMerge(orderIds: number[], targetId: number, expectedNet: number): Promise<MergeWriteResult> {
    return writeMerge("/jaonaichan/v1/merge", { order_ids: orderIds, target_id: targetId, expected_net: expectedNet });
}

/** Undo the merge of this main order (business-rules §7.6). */
export function postUnmerge(mainOrderId: number): Promise<MergeWriteResult> {
    return writeMerge(`/jaonaichan/v1/merge/${mainOrderId}/unmerge`);
}

/** The admin transferred the refund of this main order back to the customer. amount = what the screen showed; the server writes nothing when it is not the amount due now. */
export function postRefundDone(orderId: number, amount: number): Promise<MergeWriteResult> {
    return writeMerge(`/jaonaichan/v1/orders/${orderId}/refund-done`, { amount });
}

/** Edit Bill (business-rules §5A). dry_run → what would change; else the saved order. A refusal is { success: false, code, message } (400 / 409). */
export async function postOrderEditBill(orderId: number, body: OrderEditRequest & { dry_run: true }): Promise<OrderEditDryRun | OrderEditFailure>;
export async function postOrderEditBill(orderId: number, body: OrderEditRequest): Promise<OrderEditSaved | OrderEditFailure>;
export async function postOrderEditBill(orderId: number, body: OrderEditRequest): Promise<OrderEditDryRun | OrderEditSaved | OrderEditFailure> {
    return apiRequest(`/jaonaichan/v1/orders/${orderId}/edit-bill`, { method: "POST", body: JSON.stringify(body) });
}

/** Products the edit may add: RTS = RTS products with stock left · pre-order = the order's round */
export async function getOrderEditProducts(orderId: number): Promise<{ products: OrderEditProduct[] }> {
    return apiRequest(`/jaonaichan/v1/orders/${orderId}/edit-products`);
}

export async function patchOrderStatus(orderId: number, status: string): Promise<unknown> {
    return apiRequest(`/jaonaichan/v1/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
    });
}

export async function deleteBill2Batch(batchId: string): Promise<unknown> {
    return apiRequest(`/jaonaichan/v1/bill2-batch/${batchId}`, {
        method: "DELETE",
    });
}

export async function patchOrderShipping(orderId: number, shipping: { name: string, phone: string, address: string }): Promise<unknown> {
    return apiRequest(`/jaonaichan/v1/orders/${orderId}/shipping`, {
        method: "PATCH",
        body: JSON.stringify({
            shipping_name: shipping.name,
            shipping_phone: shipping.phone,
            shipping_address: shipping.address,
        }),
    });
}

export async function patchOrderInvoiceItems(orderId: number, items: InvoiceLineItem[]): Promise<unknown> {
    return apiRequest(`/jaonaichan/v1/orders/${orderId}/invoice-items`, {
        method: "PATCH",
        body: JSON.stringify({ items }),
    });
}

export async function getProductsBulkByOrders({
    orderIds,
    statuses,
    page = 1,
    perPage = 20,
}: GetProductsBulkByOrdersParams): Promise<OrderProductsBulkResponse> {
    return apiRequest("/jaonaichan/v1/orders/products/bulk", {
        method: "POST",
        body: JSON.stringify({
            order_ids: orderIds,
            ...(statuses !== undefined && { statuses }),
            page,
            per_page: perPage,
        }),
    });
}

export async function createCustomer(payload: { username: string; customer_name: string; phone: string; email?: string; status?: 'active' | 'inactive' }): Promise<{ success: boolean; data: any; message?: string }> {
    return apiRequest('/jaonaichan/v1/customers', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export async function updateCustomer(id: number, payload: { username: string; customer_name: string; phone: string; email?: string; remark?: string }): Promise<{ success: boolean; data?: any; message?: string }> {
    return apiRequest(`/jaonaichan/v1/customers/${id}`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export async function setCustomerStatus(id: number, status: 'active' | 'inactive'): Promise<{ success: boolean; message?: string }> {
    return apiRequest(`/jaonaichan/v1/customers/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    });
}

export async function resetCustomerPassword(id: number, payload: { mode: 'phone' | 'manual'; password?: string }): Promise<{ success: boolean; message?: string }> {
    return apiRequest(`/jaonaichan/v1/customers/${id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export async function importCustomers(rows: ImportCustomerRow[]): Promise<ImportCustomersResponse> {
    return apiRequest('/jaonaichan/v1/customers/import', {
        method: 'POST',
        body: JSON.stringify({ customers: rows }),
    });
}

// =========================================================================
// Dashboard
// =========================================================================

export async function getDashboardStats(year?: number): Promise<DashboardStats> {
    const qs = year ? `?year=${year}` : '';
    return apiRequest(`/jaonaichan/v1/dashboard${qs}`);
}

// =========================================================================
// Customers
// =========================================================================

import type { CustomerListResponse, GetCustomersParams, ImportCustomerRow, ImportCustomersResponse } from '../interfaces/customer.jaonaichan';

export async function getCustomers(params: GetCustomersParams = {}): Promise<CustomerListResponse> {
    const { page = 1, perPage = 20, search } = params;
    const qs = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    if (search) qs.set('search', search);
    return apiRequest(`/jaonaichan/v1/customers?${qs}`);
}

export async function getCustomerOrders(customerId: number): Promise<OrderListResponse> {
    return apiRequest(`/jaonaichan/v1/customers/${customerId}/orders`);
}

// =========================================================================
// Barcode Pack
// =========================================================================

import type {
    BarcodeImportSaveResponse,
    ConfirmPackResponse,
    GetOrderItemsResponse,
    GetVariationsResponse,
    ProductSearchResponse,
    ValidateBarcodeResponse,
    BarcodeListResponse,
    BarcodeDeleteResponse,
    TrackingParcel,
    GetImportProductsResponse,
    SetOrderQtyResponse,
    UpdateBarcodeQtyResponse,
    RemoveBarcodeImportResponse,
} from '../interfaces/barcode.jaonaichan';

const BARCODE_PACK_ENDPOINT = '/jaonaichan/v1/barcode-pack';

export async function getBarcodeOrderItems(orderId: number): Promise<GetOrderItemsResponse> {
    return apiRequest(BARCODE_PACK_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'get_order_items', order_id: orderId }),
    });
}

export async function validateBarcode(barcode: string): Promise<ValidateBarcodeResponse> {
    return apiRequest(BARCODE_PACK_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'validate_barcode', barcode }),
    });
}

export async function confirmPack(
    orderId: number,
    scanned: Record<number, string[]>,
    lotId?: number
): Promise<ConfirmPackResponse> {
    return apiRequest(BARCODE_PACK_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'confirm_pack', order_id: orderId, scanned, lot_id: lotId }),
    });
}

export async function saveTracking(
    orderId: number,
    parcels: TrackingParcel[]
): Promise<{ success: boolean }> {
    return apiRequest(BARCODE_PACK_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'save_tracking', order_id: orderId, parcels }),
    });
}

// =========================================================================
// Barcode Import
// =========================================================================

const BARCODE_IMPORT_ENDPOINT = '/jaonaichan/v1/barcode-import';

export async function searchProductsForImport(query: string): Promise<ProductSearchResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'search_products', query }),
    });
}

export async function getProductVariations(productId: number): Promise<GetVariationsResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'get_variations', product_id: productId }),
    });
}

export async function saveBarcodeImport(productId: number, barcode: string, imageBase64?: string): Promise<BarcodeImportSaveResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'save_barcode', product_id: productId, barcode, image: imageBase64 }),
    });
}

export async function getBarcodes(page = 1, perPage = 20, search?: string, productId?: number): Promise<BarcodeListResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'get_barcodes', page, per_page: perPage, search, product_id: productId }),
    });
}

export async function deleteBarcode(id: number): Promise<BarcodeDeleteResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'delete_barcode', id }),
    });
}

export async function getImportProducts(): Promise<GetImportProductsResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'get_import_products' }),
    });
}

export async function setImportOrderQty(targetId: number, qty: number): Promise<SetOrderQtyResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'set_order_qty', target_id: targetId, qty }),
    });
}

export async function updateImportBarcodeQty(targetId: number, code: string, qty: number): Promise<UpdateBarcodeQtyResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'update_barcode_qty', target_id: targetId, code, qty }),
    });
}

export async function removeImportBarcode(targetId: number, code: string): Promise<RemoveBarcodeImportResponse> {
    return apiRequest(BARCODE_IMPORT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'remove_barcode', target_id: targetId, code }),
    });
}

// =========================================================================
// Lots
// =========================================================================

import type { Lot } from '../interfaces/lot.jaonaichan';

export async function getLots(): Promise<Lot[]> {
    return apiRequest('/jaonaichan/v1/lots');
}

export async function createLot(): Promise<Lot> {
    return apiRequest('/jaonaichan/v1/lots', { method: 'POST' });
}

// =========================================================================
// Invoices
// =========================================================================

import type { InvoiceListResponse, SaveInvoicePayload, SaveInvoiceResponse, InvoiceRecord } from '../interfaces/invoice.jaonaichan';

export async function saveInvoice(payload: SaveInvoicePayload): Promise<SaveInvoiceResponse> {
    return apiRequest('/jaonaichan/v1/invoices', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export async function getInvoices(params: { page?: number; perPage?: number; search?: string } = {}): Promise<InvoiceListResponse> {
    const { page = 1, perPage = 20, search } = params;
    const qs = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    if (search) qs.set("search", search);
    return apiRequest(`/jaonaichan/v1/invoices?${qs}`);
}

export async function getInvoice(id: number): Promise<{ success: boolean; data: InvoiceRecord }> {
    return apiRequest(`/jaonaichan/v1/invoices/${id}`);
}

// =========================================================================
// Profile
// =========================================================================

function mapProfile(raw: Record<string, unknown>): UserProfile {
    return {
        id:           raw.id as number,
        username:     raw.username as string,
        email:        raw.email as string,
        displayName:  raw.display_name as string,
        firstName:    (raw.first_name as string) ?? "",
        lastName:     (raw.last_name as string) ?? "",
        nickname:     (raw.nickname as string) ?? "",
        description:  (raw.description as string) ?? "",
        registeredAt: raw.registered_at as string,
        roles:        raw.roles as string[],
        role:         raw.role as string,
        avatarUrl:    raw.avatar_url as string,
    };
}

export async function getProfile(): Promise<UserProfile> {
    const raw = await apiRequest<Record<string, unknown>>("/bigboss-auth/v1/profile");
    return mapProfile(raw);
}

export async function patchProfile(payload: PatchProfilePayload): Promise<PatchProfileResponse> {
    const raw = await apiRequest<{
        success: boolean;
        message: string;
        updated: string[];
        data: Record<string, unknown>;
    }>("/bigboss-auth/v1/profile", {
        method: "PATCH",
        body: JSON.stringify(payload),
    });
    return { ...raw, data: mapProfile(raw.data) };
}

// =========================================================================
// PromptPay QR Plugin Config
// =========================================================================

import type { PromptPayConfig, UpdatePromptPayConfigResponse } from '../interfaces/promptpay.jaonaichan';

export interface PromptPayQRResponse {
    phone: string;
    amount: number;
    qr_url: string;
}

export interface VerifySlipResponse {
    success: boolean;
    message: string;
    redirect?: string;
}

export async function getPromptPayConfig(): Promise<PromptPayConfig> {
    return apiRequest('/promptpay/v1/config');
}

export async function getPromptPayQR(amount: number): Promise<PromptPayQRResponse> {
    return apiRequest(`/promptpay/v1/qr?amount=${amount}`);
}

export async function verifySlipForInvoice(file: File, amount: number): Promise<VerifySlipResponse> {
    const form = new FormData();
    form.append('slip', file);
    form.append('amount', String(amount));
    const res = await apiFetch('/promptpay/v1/verify-slip', { method: 'POST', body: form });
    return res.json();
}

export async function patchInvoice(id: number, status: 'draft' | 'sent' | 'paid'): Promise<SaveInvoiceResponse> {
    return apiRequest(`/jaonaichan/v1/invoices/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    });
}

export async function updatePromptPayConfig(payload: Partial<PromptPayConfig>): Promise<UpdatePromptPayConfigResponse> {
    return apiRequest('/promptpay/v1/config', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

// =========================================================================
// Social Login Plugin Settings
// =========================================================================

import type { SocialLoginSettings, SocialLoginSettingsApiResponse } from '../interfaces/social-login.jaonaichan';

export async function getSocialLoginSettings(): Promise<SocialLoginSettings> {
    const res = await apiRequest<SocialLoginSettingsApiResponse>('/bigboss-auth/v1/social-login-settings');
    return res.data;
}

export async function updateSocialLoginSettings(payload: Partial<SocialLoginSettings>): Promise<SocialLoginSettingsApiResponse> {
    return apiRequest('/bigboss-auth/v1/social-login-settings', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

// =========================================================================
// RTS Shipping Settings
// =========================================================================

export interface RtsShippingSettings {
    zone_name: string;
    method_title: string;
    cost: number;
    instance_id: number | null;
    min_amount: number;
}

export async function getRtsShippingSettings(): Promise<RtsShippingSettings> {
    return apiRequest('/jaonaichan/v1/settings/rts-shipping');
}

export async function updateRtsShippingSettings(cost: number, minAmount: number): Promise<{ success: boolean; cost: number; min_amount: number }> {
    return apiRequest('/jaonaichan/v1/settings/rts-shipping', {
        method: 'POST',
        body: JSON.stringify({ cost, min_amount: minAmount }),
    });
}

// =========================================================================
// Shop banners (Banner Management)
// =========================================================================

export async function getBanners(): Promise<BannerListResponse> {
    return apiRequest('/jaonaichan/v1/banners');
}

/** replaces the whole list (the order of the array is the display order) and the settings, in one save */
export async function saveBanners(banners: Banner[], settings: BannerSettings): Promise<BannerListResponse> {
    return apiRequest('/jaonaichan/v1/banners', {
        method: 'PUT',
        body: JSON.stringify({ banners, settings }),
    });
}

/** multipart — apiFetch (not apiRequest) so the browser sets the boundary itself */
export async function uploadBannerImage(file: File): Promise<BannerUploadResponse> {
    const body = new FormData();
    body.append('file', file);
    const res = await apiFetch('/jaonaichan/v1/banners/upload', { method: 'POST', body });
    return res.json();
}

// Product Management (list)
/** `trash` = only the products in the trash */
export async function getProducts(trash = false): Promise<ProductListResponse> {
    return apiRequest(`/jaonaichan/v1/products${trash ? '?status=trash' : ''}`);
}

/** moves the product to the trash (restoreProduct brings it back) */
export async function deleteProduct(id: number): Promise<ProductDeleteResponse> {
    return apiRequest(`/jaonaichan/v1/products/${id}`, { method: 'DELETE' });
}

/** takes a product out of the trash; it comes back as a draft */
export async function restoreProduct(id: number): Promise<ProductRestoreResponse> {
    return apiRequest(`/jaonaichan/v1/products/${id}/restore`, { method: 'POST' });
}

// Product Management (form). A refusal comes back as WordPress's error body, not as a thrown error: check "success" in the answer.
export async function getProduct(id: number): Promise<ProductSaveResponse> {
    return apiRequest(`/jaonaichan/v1/products/${id}`);
}

export async function createProduct(input: ProductInput): Promise<ProductSaveResponse> {
    return apiRequest('/jaonaichan/v1/products', { method: 'POST', body: JSON.stringify(input) });
}

export async function updateProduct(id: number, input: ProductInput): Promise<ProductSaveResponse> {
    return apiRequest(`/jaonaichan/v1/products/${id}`, { method: 'PUT', body: JSON.stringify(input) });
}

/** the round / Ready-to-ship choices and the recent tags */
export async function getProductOptions(): Promise<ProductOptionsResponse> {
    return apiRequest('/jaonaichan/v1/products/options');
}

/** `excludeId` = the product being edited, so its own SKU is not "taken" */
export async function checkProductSku(code: string, excludeId?: number): Promise<ProductSkuCheckResponse> {
    return apiRequest(`/jaonaichan/v1/products/sku-check?code=${encodeURIComponent(code)}${excludeId ? `&exclude=${excludeId}` : ''}`);
}

/** multipart — apiFetch (not apiRequest) so the browser sets the boundary itself */
export async function uploadProductImage(file: File): Promise<ProductUploadResponse> {
    const body = new FormData();
    body.append('file', file);
    const res = await apiFetch('/jaonaichan/v1/products/upload', { method: 'POST', body });
    return res.json();
}

// Purchase Order
/** `round` = a round's category id, "ready", or "" for the newest round */
export async function getPoLines(round: string): Promise<PoLinesResponse> {
    return apiRequest(`/jaonaichan/v1/po/lines${round ? `?round=${round}` : ''}`);
}

export async function savePoLine(body: PoSaveRequest): Promise<PoWriteResponse> {
    return apiRequest('/jaonaichan/v1/po/lines', { method: 'PATCH', body: JSON.stringify(body) });
}

export async function setPoConfirmed(action: 'confirm' | 'unlock', body: PoConfirmRequest): Promise<PoWriteResponse> {
    return apiRequest(`/jaonaichan/v1/po/${action}`, { method: 'POST', body: JSON.stringify(body) });
}

// Bill 2 Unit Prices
/** `round` = a round's category id, or "" for the newest round */
export async function getBill2Round(round: string): Promise<Bill2State | Bill2Refusal> {
    return apiRequest(`/jaonaichan/v1/bill2/round${round ? `?round=${round}` : ''}`);
}

export async function sendBill2(action: Bill2Action, body: Bill2Request): Promise<Bill2Result | Bill2Refusal> {
    return apiRequest(`/jaonaichan/v1/bill2/${action}`, { method: 'POST', body: JSON.stringify(body) });
}

// Product settings (rounds, tags, Ready to ship). A refusal comes back as WordPress's error body, not as a thrown error: check "success" in the answer.
const SETTINGS = '/jaonaichan/v1/product-settings';
const json = (body: object) => JSON.stringify(body);

export async function getProductSettings(): Promise<SettingsResponse<ProductSettings>> {
    return apiRequest(SETTINGS);
}

export async function createProductRound(input: RoundInput): Promise<SettingsResponse<SettingsRound>> {
    return apiRequest(`${SETTINGS}/rounds`, { method: 'POST', body: json(input) });
}

export async function updateProductRound(id: number, input: RoundInput): Promise<SettingsResponse<SettingsRound>> {
    return apiRequest(`${SETTINGS}/rounds/${id}`, { method: 'PUT', body: json(input) });
}

export async function renameProductTag(id: number, name: string): Promise<SettingsResponse<SettingsTag>> {
    return apiRequest(`${SETTINGS}/tags/${id}`, { method: 'PUT', body: json({ name }) });
}

/** every product that has tag `id` gets `into`, then tag `id` is deleted */
export async function mergeProductTag(id: number, into: number): Promise<SettingsResponse<TagMerged>> {
    return apiRequest(`${SETTINGS}/tags/${id}/merge`, { method: 'POST', body: json({ into }) });
}

/** only a tag no product (except trashed ones) uses */
export async function deleteProductTag(id: number): Promise<SettingsOk | SettingsRefused> {
    return apiRequest(`${SETTINGS}/tags/${id}`, { method: 'DELETE' });
}

// Purchase Order translations (the dictionary of the PO document). A bad row comes back as WordPress's error body { code, message }: check "items" in the answer.
export async function getPoTranslations(): Promise<PoTranslationsResponse> {
    return apiRequest('/jaonaichan/v1/po/translations');
}

/** product pictures as data URLs (the image server has no CORS header, so the browser cannot read them itself); at most 50 products per call */
export async function getPoThumbs(ids: number[]): Promise<PoThumbsResponse> {
    return apiRequest(`/jaonaichan/v1/po/thumbs?ids=${ids.join(',')}`);
}

/** at most 300 words per call (the server refuses more); an upsert by the Thai word */
export async function savePoTranslations(items: PoTranslationInput[]): Promise<PoTranslationsSaveResponse | { code: string; message: string }> {
    return apiRequest('/jaonaichan/v1/po/translations', { method: 'PUT', body: JSON.stringify({ items }) });
}
