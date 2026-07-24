import type { ProductProviderAdapter } from "@/lib/product-providers/types";

export const manualProvider: ProductProviderAdapter = {
  code: "MANUAL",
  async fulfillOrder() {
    return {
      success: false,
      errorMessage: "Sản phẩm cần xử lý thủ công",
    };
  },
};
