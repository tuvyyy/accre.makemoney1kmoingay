import type { AppSettings, Order, Product, Provider } from "@/types";

export const SHOP_NAME = "acc re";
export const SHOP_TAGLINE = "mini shop tai khoan so";

export const DEFAULT_PRODUCT_IMAGE =
  "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=80";

export const fallbackProviders: Provider[] = [];

export const fallbackProducts: Product[] = [];

export const fallbackOrders: Order[] = [];

export const fallbackSettings: AppSettings = {
  maintenance_message: "Shop đang hoạt động bình thường",
  maintenance_mode: false,
  allow_new_orders: true,
  allow_order_lookup: true,
};
