import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProductCatalogueCard, type VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function product(overrides: Partial<VintageProductPresentation> = {}) {
  return {
    id: "p1",
    slug: "canva-pro-1-nam",
    name: "Canva Pro 1 năm",
    sell_price: 149000,
    stock_status: "IN_STOCK",
    fulfillment_type: "API",
    sold_count: 342,
    is_featured: false,
    brand: "CANVA",
    displayCategory: "Design",
    displayHue: "#000",
    displayNote: "",
    displayTag: null,
    originalPrice: 0,
    ...overrides,
  } as VintageProductPresentation;
}

describe("catalogue card Mua ngay", () => {
  it("links email-checkout products straight to the checkout page", () => {
    const html = renderToStaticMarkup(
      <ProductCatalogueCard onView={() => undefined} product={product({ checkout_input_mode: "EMAIL" })} />,
    );
    expect(html).toContain('href="/checkout/canva-pro-1-nam"');
    expect(html).toContain("Mua ngay");
  });

  it("uses the quick-order button (not the letter opener) for other products", () => {
    const html = renderToStaticMarkup(
      <ProductCatalogueCard onView={() => undefined} product={product({ checkout_input_mode: "NONE" })} />,
    );
    expect(html).not.toContain("Xem và mua");
    expect(html).toMatch(/<button[^>]*actionButton[^>]*>[\s\S]*Mua ngay/);
  });

  it("hides Mua ngay for products that cannot be bought", () => {
    const html = renderToStaticMarkup(
      <ProductCatalogueCard onView={() => undefined} product={product({ stock_status: "OUT_OF_STOCK" })} />,
    );
    expect(html).not.toContain("Mua ngay");
  });
});
