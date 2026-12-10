export type ProductType = "preorder" | "ready";
export type PetType = "cat" | "dog" | "both";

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
