import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WarrantyEditor } from "@/components/admin/products/WarrantyEditor";
import { AdminProductsWorkspace } from "@/components/admin/AdminProductsWorkspace";
import type { Product } from "@/types/products";
import type { Provider } from "@/types/providers";

describe("product warranty picker", () => {
  it("offers all requested durations in one field", () => {
    const html = renderToStaticMarkup(<WarrantyEditor className="" original="" value="Không bảo hành" onChange={() => {}} />);
    expect(html.match(/<select/g)).toHaveLength(1);
    expect(html).toContain("Bảo hành bao lâu?");
    for (const term of ["12 giờ", "24 giờ", "3 ngày", "7 ngày", "15 ngày", "1 tháng", "3 tháng", "6 tháng", "10 tháng", "1 năm"]) {
      expect(html).toContain(">" + term + "</option>");
    }
    expect(html).not.toMatch(/<input|<textarea|<button/);
  });

  it.each(["Bảo hành full", "Bảo hành 17h", "Bảo hành login"])("retains %s when editing a legacy product", original => {
    const html = renderToStaticMarkup(<WarrantyEditor className="" original={original} value={original} onChange={() => {}} />);
    expect(html).toContain(`value="${original}" selected=""`);
  });
});

const source: Provider = {
  id: "source", code: "DEMO", name: "Kho mẫu", type: "API", is_active: true,
  api_key_env_name: null, base_url: null, description: null, created_at: "", updated_at: "",
};
const product: Product = {
  id: "item", name: "Gói 30 ngày", slug: "goi", is_active: true, created_at: "", updated_at: "",
  provider_product_id: "original", provider_id: source.id, provider: source, external_product_id: "SP-1",
  description: null, warranty_policy: null, support_level: null, image_url: null, category: null,
  stock_status: "OUT_OF_STOCK", stock_quantity: 0, cost_price: 75000, sell_price: 100000,
  cost_price_known: true, fulfillment_type: "API",
};

function render(provider: string, canEdit = true, patch: Partial<Product> = {}) {
  return renderToStaticMarkup(<AdminProductsWorkspace
    providers={[source]} initialProvider={provider} initialError={false}
    canEdit={canEdit} canReadProviders={canEdit} canSync={canEdit}
    initialData={{
      counts: { all: 1, active: 1, hidden: 0, attention: 1, outOfStock: 1 },
      items: [{ ...product, ...patch }], page: 1, pageSize: 40, total: 1,
    }}
  />);
}

describe("product workspace", () => {
  it("shows package duration separately from the warranty on own and API listings", () => {
    for (const provider of ["OWN_STORE", source.code, "ALL"]) {
      const html = render(provider, true, {
        name: "Drive", warranty_policy: "Bảo hành 7 ngày",
        warranty_terms: { usage: "6 tháng", remedies: [], conditions: "" },
      });
      expect(html).toContain(">Gói 6 tháng</span>");
      expect(html).toContain('aria-label="Chỉnh sửa Drive · Gói 6 tháng"');
      if (provider === "OWN_STORE") expect(html).toContain("Bảo hành 7 ngày");
    }
    expect(render("OWN_STORE", true, { name: "Drive", warranty_policy: "Bảo hành 2 tháng" })).not.toContain("Gói 2 tháng");
  });

  it("keeps same-name listings distinct across sources in the shop", () => {
    const own = { ...source, id: "own", code: "OWN_STORE", name: "Kho của tôi", type: "MANUAL" as const };
    const local: Product = {
      ...product, id: "own-listing", provider: own, provider_id: own.id,
      provider_product_id: "own-stock", slug: "goi-tu-lam", sell_price: 89000,
      fulfillment_mode: "MANUAL", fulfillment_type: "MANUAL", stock_status: "UNKNOWN", stock_quantity: null,
    };
    const html = renderToStaticMarkup(<AdminProductsWorkspace
      providers={[own, source]} initialProvider="ALL" initialStatus="ACTIVE" initialError={false}
      canEdit canReadProviders canSync initialData={{
        counts: { all: 2, active: 2, hidden: 0, attention: 1, outOfStock: 1 },
        items: [product, local], page: 1, pageSize: 40, total: 2,
      }}
    />);
    expect(html.match(/role="switch"/g)).toHaveLength(2);
    expect(html).toContain('href="/products?product=goi"');
    expect(html).toContain('href="/products?product=goi-tu-lam"');
    expect(html).toContain("89.000đ");
    expect(html).toContain("100.000đ");
    expect(html.match(/Tạo bản tự làm/g)).toHaveLength(1);
    expect(html.match(/Xóa sản phẩm/g)).toHaveLength(1);
    expect(html).not.toContain("Chọn tất cả trên trang");
    expect(html).not.toContain("Số dư các nguồn");
  });

  it("offers a balance overview for all sources and a sync action for one source", () => {
    const all = render("API_ONLY");
    expect(all).toContain("Số dư các nguồn");
    expect(all).not.toContain("Đồng bộ kho");
    expect(render(source.code)).toContain("Đồng bộ kho");
    expect(all).toContain("Nguồn hết hàng");
    expect(all).toContain("+25.000đ");
    expect(all).toContain("25%");
  });

  it("avoids suggesting a margin when cost is unknown", () => {
    const html = render(source.code, true, { cost_price_known: false });
    expect(html).toContain("chưa rõ");
    expect(html).not.toContain("+25.000đ");
  });

  it("does not offer bulk edits, sync or creation to read-only users", () => {
    const html = render(source.code, false);
    expect(html).not.toContain("Thêm sản phẩm");
    expect(html).not.toContain("Tạo bản tự làm");
    expect(html).not.toContain("Chọn tất cả trên trang");
    expect(html).not.toContain("Đồng bộ nguồn");
    expect(html).not.toContain("Đồng bộ kho");
    expect(html).toContain('aria-label="Xem Gói 30 ngày"');
  });

  it("distinguishes manual delivery from an inventory that can be managed", () => {
    expect(render("OWN_STORE", true, { fulfillment_mode: "MANUAL" })).toContain("Bật kho tự động");
    const local = render("OWN_STORE", true, { fulfillment_mode: "LOCAL_INVENTORY" });
    expect(local).toContain("Quản lý kho");
    expect(local).not.toContain("Số dư các nguồn");
  });
});
