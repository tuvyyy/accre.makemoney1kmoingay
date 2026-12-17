import type { Provider, ProviderProduct } from "./providers";

export type FulfillmentType = "API" | "LOCAL_INVENTORY" | "MANUAL";
export type CheckoutInputMode = "NONE" | "EMAIL";

export type ShopProduct = {
  id: string;
  provider_product_id: string | null;
  slug: string;
  name: string;
  sell_price: number;
  compare_at_price?: number | null;
  description: string | null;
  warranty_policy: string | null;
  warranty_terms?: import("@/lib/warranty").WarrantyTerms | null;
  support_level: string | null;
  is_featured?: boolean;
  is_active: boolean;
  show_on_web?: boolean;
  show_on_telegram?: boolean;
  fulfillment_mode?: FulfillmentType | null;
  checkout_input_mode?: CheckoutInputMode;
  created_at: string;
  updated_at: string;
  provider_product?: ProviderProduct | null;
};

export type Product = ShopProduct & {
  source_warranty_policy?: string | null;
  max_purchase_quantity?: number;
  provider_id: string | null;
  external_product_id: string | null;
  category: string | null;
  image_url: string | null;
  cost_price: number;
  cost_price_known?: boolean;
  stock_quantity?: number | null;
  stock_known?: boolean;
  /** Units in paid/fulfilled web orders; null when unknown. */
  sold_count?: number | null;
  stock_status: string;
  fulfillment_type: FulfillmentType;
  provider?: Provider | null;
};

export type AdminProductView = "SHOP" | "SOURCE";

export type AdminProductListStatus =
  | "ACTIVE"
  | "ATTENTION"
  | "ALL"
  | "HIDDEN"
  | "OUT_OF_STOCK"
  | "AVAILABLE"
  | "RECENT";

export type AdminProductListCounts = {
  all: number;
  active: number;
  hidden: number;
  outOfStock: number;
  attention: number;
};

export type AdminProductListQuery = {
  page: number;
  pageSize: number;
  providerCode: string | null;
  view: AdminProductView;
  status: AdminProductListStatus;
  query: string;
};

export type AdminProductListResult = {
  items: Product[];
  page: number;
  pageSize: number;
  total: number;
  counts: AdminProductListCounts;
};
