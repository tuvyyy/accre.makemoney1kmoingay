import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { structureProductNote } from "@/components/shop/OrderSummary";

describe("structureProductNote", () => {
  it("turns inline ✦ HEADING • item text into headings and bullet lists", () => {
    const text = "✦ QUYỀN LỢI • Thời hạn sử dụng: 1 tháng • 1TB dung lượng Google Drive ✦ CÁCH DÙNG • Tham gia bằng hình thức Add Family";
    expect(structureProductNote(text)).toBe(
      "**QUYỀN LỢI**\n- Thời hạn sử dụng: 1 tháng\n- 1TB dung lượng Google Drive\n\n**CÁCH DÙNG**\n- Tham gia bằng hình thức Add Family",
    );
  });

  it("keeps a leading sentence as a list item instead of a heading", () => {
    expect(structureProductNote("Gói dùng chung • Bảo hành full")).toBe("- Gói dùng chung\n- Bảo hành full");
  });

  it("leaves descriptions without bullets untouched", () => {
    expect(structureProductNote("Dòng 1\n- mục")).toBe("Dòng 1\n- mục");
  });
});
