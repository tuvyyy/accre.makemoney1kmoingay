import { detailTitle } from "@/lib/catalogue-duration";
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

describe("catalogue titles", () => {
  it.each([
    ["Slot Drive 2TB Chính chủ", "1 tháng", "Slot Drive 2TB Chính chủ · 1 tháng"],
    ["Slot Gemini Pro Chính chủ", "1 năm", "Slot Gemini Pro Chính chủ · 1 năm"],
    ["Chat GPT Plus Pix @gmail", "12h", "Chat GPT Plus Pix @gmail · 12 giờ"],
    ["Canva Pro (12 giờ)", null, "Canva Pro · 12 giờ"],
    ["[1 tháng] Drive", null, "Drive · 1 tháng"],
    ["Drive 2TB · 1 tháng", "2 tháng", "Drive 2TB · 2 tháng"],
    ["Drive 2TB", null, "Drive 2TB"],
  ])("shows the package once for %s", (name, usage, title) => {
    const item = product({ name, warranty_terms: usage ? { usage, conditions: "", remedies: [] } : null, warranty_policy: "Bảo hành 7 ngày" });
    const html = renderToStaticMarkup(<ProductCatalogueCard onView={() => undefined} product={item} />);
    expect(html).toContain(`title="${title}"`);
    expect(html).toContain(`aria-label="Mở thư sản phẩm ${title}"`);
    // The heading holds the name; the plan length sits in its own tag under it.
    const [heading, duration] = title.split(" · ");
    expect(html.match(/<h3[^>]*>(.*?)<\/h3>/)?.[1].replace(/<[^>]+>/g, "")).toBe(heading);
    if (duration) expect(html).toContain(`>${duration}</span>`);
    expect(html).toContain(">Bảo hành 7 ngày</span>");
    if (usage) expect(detailTitle(item)).toBe(title);
  });

  it("shows the saved warranty separately from a year of access, once", () => {
    const item = product({ name: "Drive (Bảo hành 6 tháng)", warranty_policy: "Bảo hành 6 tháng",
      warranty_terms: { usage: "1 năm", conditions: "", remedies: [] } });
    const html = renderToStaticMarkup(<ProductCatalogueCard onView={() => undefined} product={item} />);
    expect(html).toContain('title="Drive · 1 năm"');
    expect(html.match(/Bảo hành 6 tháng/g)).toHaveLength(1);
  });

  it("keeps the Link prefix so invite-link packages read the same as in admin", () => {
    const item = product({ name: "Link Capcut 30D Chính Chủ", warranty_policy: "Bảo hành 1 tháng",
      warranty_terms: { usage: "1 tháng", conditions: "", remedies: [] } });
    const html = renderToStaticMarkup(<ProductCatalogueCard onView={() => undefined} product={item} />);
    expect(html).toMatch(/<h3[^>]*>Link Capcut/);
  });

  it("never mistakes BH12H for the package duration", () => {
    const item = product({ name: "ChatGPT Plus Pix @gmail BH12H", warranty_policy: "Bảo hành 12h" });
    const html = renderToStaticMarkup(<ProductCatalogueCard onView={() => undefined} product={item} />);
    expect(html).toContain('title="Chat GPT Plus Pix @gmail"');
    expect(html).toContain(">Bảo hành 12 giờ</span>");
  });

  it("preserves a shorter warranty note alongside the package duration", () => {
    const item = product({ name: "Drive (Bảo hành 7 ngày)", warranty_terms: { usage: "1 năm", conditions: "", remedies: [] } });
    const html = renderToStaticMarkup(<ProductCatalogueCard onView={() => undefined} product={item} />);
    expect(html).toContain('title="Drive · 1 năm"');
    expect(html).toContain(">Bảo hành 7 ngày</span>");
    expect(detailTitle(item)).toBe("Drive (Bảo hành 7 ngày) · 1 năm");
  });

  it("retains unrelated notes and never uses warranty as package duration", () => {
    const html = renderToStaticMarkup(<ProductCatalogueCard onView={() => undefined}
      product={product({ name: "Drive (Email riêng) · Bảo hành 7 ngày" })} />);
    expect(html).toContain('title="Drive"');
    expect(html).toContain("Email riêng");
  });
});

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
