import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShopContactFooter } from "@/components/shop/ShopContactFooter";

describe("ShopContactFooter component", () => {
  it("renders admin name, Zalo contact, and lookup links", () => {
    const html = renderToStaticMarkup(
      <ShopContactFooter
        support={{
          payment_bank_name: "",
          payment_bank_code: "",
          payment_account_number: "",
          payment_account_name: "",
          payment_qr_note: "",
          support_zalo_name: "Nguyễn Ngọc Tú Vy",
          support_zalo_phone: "0901234567",
          support_zalo_url: "https://zalo.me/0901234567",
          support_zalo_qr_image: "",
        }}
      />,
    );

    expect(html).toContain("Nguyễn Ngọc Tú Vy");
    expect(html).toContain("0901234567");
    expect(html).toContain('href="https://zalo.me/0901234567"');
    expect(html).toContain("Tra cứu đơn hàng");
    expect(html).toContain("Nhắn Zalo Admin");
  });

  it("handles null or fallback support gracefully", () => {
    const html = renderToStaticMarkup(<ShopContactFooter support={null} />);

    expect(html).toContain("Admin hỗ trợ");
    expect(html).toContain('href="https://zalo.me/0368878419"');
    expect(html).toContain("Tra cứu đơn hàng");
  });
});

