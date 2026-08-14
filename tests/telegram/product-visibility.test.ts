import { describe, expect, it, vi } from "vitest";
import { resolveTelegramProduct } from "@/lib/telegram/products";
import type { Product } from "@/types/products";

const hiddenProduct = {
  id: "54d69b64-c763-4aa5-942e-65f4fc9062ae",
  slug: "hidden-on-telegram",
  is_active: true,
  show_on_telegram: false,
} as Product;

describe("Telegram product callback visibility", () => {
  it("rejects a crafted slug callback for a Telegram-hidden product", async () => {
    const getProductBySlug = vi.fn(async () => hiddenProduct);
    const result = await resolveTelegramProduct(hiddenProduct.slug, {
      getProductBySlug,
      getActiveProducts: vi.fn(async () => [hiddenProduct]),
    });
    expect(result).toBeNull();
  });

  it("rejects a crafted compact-id callback for a Telegram-hidden product", async () => {
    const getProductBySlug = vi.fn(async () => hiddenProduct);
    const result = await resolveTelegramProduct(`id_${hiddenProduct.id}`, {
      getProductBySlug,
      getActiveProducts: vi.fn(async () => [hiddenProduct]),
    });
    expect(result).toBeNull();
    expect(getProductBySlug).not.toHaveBeenCalled();
  });
});
