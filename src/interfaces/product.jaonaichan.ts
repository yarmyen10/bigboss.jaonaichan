export type ProductType = "preorder" | "ready";
export type PetType = "cat" | "dog" | "both";
export type StockStatus = "instock" | "outofstock" | "onbackorder";

/** One row of the product list (theme src/api/products_api.php). */
export interface Product {
  id: number;
  /** the SKU */
  code: string;
  name: string;
  /** what the bills do (the rts tag), not the category */
  type: ProductType;
  pet: PetType;
  categories: string[];
  flavors: string[];
  sizes: string[];
  /** null = stock is not counted · 0 = out of stock */
  stock: number | null;
  /** main image, thumbnail size (null = no image) */
  thumb?: string | null;
  status: "published" | "draft";
  /** catalog visibility is not "hidden" */
  active: boolean;
  /** the shop (category) and the bills (tag) disagree */
  conflict: null | "tag_only" | "category_only";
}

export interface ProductListResponse {
  success: boolean;
  data?: Product[];
  message?: string;
}

export interface ProductDeleteResponse {
  success?: boolean;
  message?: string;
}

/** POST /products/:id/restore: `{ success: true }`, or WordPress's error body (404 product_not_found, 422 not_in_trash) */
export type ProductRestoreResponse = ProductDeleteResponse;

// ---- the form (create / edit a Simple product) ----

export interface ProductImage {
  /** attachment id: this is what a save sends back */
  id: number;
  url: string;
}

/** One product as the form holds it (GET /products/:id and the answer of POST / PUT). */
export interface ProductAttribute {
  name: string;
  values: string[];
}

export interface ProductVariation {
  /** the saved variation (orders and barcodes use it) · null = a new one */
  id: number | null;
  /** one value per attribute, in the attributes' order */
  values: string[];
  /** numbers as text, "" = none */
  price: string;
  qty: string;
  /** false = off sale (the variation stays) */
  enabled: boolean;
}

export interface ProductDetail {
  id: number;
  type: ProductType;
  /** pre-order only: the round's category id (null = none yet) */
  round: number | null;
  pet: PetType;
  /** free tags only: the system tags (rts…) that decide the bills are not the form's to edit */
  tags: string[];
  /** the SKU */
  code: string;
  name: string;
  /** the shop (supplier) as typed, "" = none; nothing reads it yet (a later purchase order matches it by exact name) */
  shop: string;
  dataType: "simple" | "variable" | "other";
  /** false = this product is built in a way the form cannot show (shop-wide attributes, an "Any" variation, another type): edit it in wp-admin */
  editable: boolean;
  /** Variable only: what makes the variations, and one row per variation that fits (switched-off ones too) */
  attributes: ProductAttribute[];
  variations: ProductVariation[];
  /** numbers as text, "" = none */
  regularPrice: string;
  salePrice: string;
  stockManaged: boolean;
  stockQty: string;
  /** what the shop knows now. Only the admin's choice when stock is not counted; "onbackorder" is only ever set in wp-admin */
  stockStatus: StockStatus;
  image: ProductImage | null;
  gallery: ProductImage[];
  /** html for the editor, already cleaned by the server */
  description: string;
  status: "published" | "draft";
  active: boolean;
  conflict: null | "tag_only" | "category_only";
  /** the wp-admin page of this product */
  editUrl: string;
}

/** What a save sends: the same keys, the images as attachment ids. */
export type ProductInput = Omit<ProductDetail, "id" | "image" | "gallery" | "conflict" | "editUrl" | "dataType" | "editable" | "stockStatus"> & {
  dataType: "simple" | "variable";
  /** Simple + stock not counted only (the server ignores it otherwise). Left out = the server keeps what the product has */
  stockStatus?: "instock" | "outofstock";
  image: number | null;
  gallery: number[];
  /** create only: the product this one is a copy of (the server takes from it what the form does not show) */
  copyFrom?: number;
};

export interface ProductOptions {
  /** pre-order rounds, newest first */
  rounds: { id: number; name: string }[];
  /** the Ready to ship category (null = none exists, so nothing can be saved as ready) */
  ready: { id: number; name: string } | null;
  /** recently created free tags, for the suggestions */
  tags: string[];
}

export interface ProductOptionsResponse {
  success: boolean;
  data?: ProductOptions;
}

export interface ProductSaved {
  success: true;
  data: ProductDetail;
}

/** WordPress's own error body. `data.fields` maps a form field to its message (422 invalid_product). */
export interface ProductRefused {
  code: string;
  message: string;
  data?: { status?: number; fields?: Record<string, string> };
}

/** GET / POST / PUT of one product: the product, or the refusal (404 product_not_found, 422 invalid_product / not_simple, 500 …). */
export type ProductSaveResponse = ProductSaved | ProductRefused;

export interface ProductSkuCheckResponse {
  success: boolean;
  taken: boolean;
}

export interface ProductUploadResponse extends ProductImage {
  success?: boolean;
  /** WordPress error body when refused (upload_type / upload_too_big / upload_missing) */
  code?: string;
  message?: string;
}
