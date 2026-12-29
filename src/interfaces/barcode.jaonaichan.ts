export interface BarcodeOrderItem {
    product_id: number;
    order_item_id: number;
    name: string;
    qty: number;
    /** so many of qty were held back in an earlier round and bought in another order; sku and image come along when this order does not have the product */
    held?: number;
    sku?: string;
    image?: string | null;
}

/** Goes in the parcel and has no barcode: the packer ticks it. The key changes with the gift. */
export interface BarcodeGift {
    key: string;
    name: string;
    qty: number;
    packed: boolean;
}

export interface GetOrderItemsResponse {
    items: BarcodeOrderItem[];
    /** absent on an older server */
    gifts?: BarcodeGift[];
}

export interface ValidateBarcodeResponse {
    product_id: number;
    product_name: string;
}

export interface ConfirmPackResponse {
    success: boolean;
    // a refused request is a WP_Error body ({ code, message, data }) with HTTP 4xx — apiRequest returns it instead of throwing
    code?: string;
    message?: string;
}

export interface TrackingParcel {
    carrier: 'kerry' | 'flash' | 'jt' | 'thaipost' | 'spx';
    number: string;
}

// =========================================================================
// Barcode Import
// =========================================================================

export interface ProductSearchResult {
    product_id: number;
    name: string;
    sku: string;
    barcode_count: number;
    type: 'simple' | 'variable';
}

export interface ProductSearchResponse {
    products: ProductSearchResult[];
}

export interface ProductVariation {
    variation_id: number;
    name: string;
    sku: string;
    barcode_count: number;
}

export interface GetVariationsResponse {
    variations: ProductVariation[];
}

export interface BarcodeImportSaveResponse {
    success: boolean;
    message: string;
    barcode_count?: number;
}

export interface BarcodeRecord {
    id: number;
    barcode: string;
    product_id: number;
    product_name: string;
    status: 'available' | 'packed' | 'cancelled';
    created_at: string;
    image_base64?: string | null;
}

export interface BarcodeListResponse {
    barcodes: BarcodeRecord[];
    total: number;
    total_pages: number;
}

export interface BarcodeDeleteResponse {
    success: boolean;
    message?: string;
}

// =========================================================================
// Barcode Import v2 — product list UI
// =========================================================================

export interface ImportBarcode {
    code: string;
    received_qty: number;
    last_scan_at: string;
}

export interface ImportVariant {
    variant_id: number;
    name: string;
    sku: string;
    order_qty: number;
    barcodes: ImportBarcode[];
}

export interface ImportProduct {
    product_id: number;
    name: string;
    sku: string;
    image_url: string;
    category: string;
    type: 'simple' | 'variable';
    order_qty: number;
    barcodes: ImportBarcode[];
    variants: ImportVariant[];
}

export interface GetImportProductsResponse {
    products: ImportProduct[];
}

export interface SetOrderQtyResponse {
    success: boolean;
}

export interface UpdateBarcodeQtyResponse {
    success: boolean;
    received_qty: number;
}

export interface RemoveBarcodeImportResponse {
    success: boolean;
}
