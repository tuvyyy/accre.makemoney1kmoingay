import type { AppSettings, Product, Provider } from "@/types";

export const fallbackProviders: Provider[] = [];

export const fallbackProducts: Product[] = [];

export const fallbackSettings: AppSettings = {
  maintenance_message: "Shop đang hoạt động bình thường",
  maintenance_mode: false,
  allow_new_orders: true,
  allow_order_lookup: true,
};
