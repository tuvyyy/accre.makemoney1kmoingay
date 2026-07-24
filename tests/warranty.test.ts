import { describe, expect, it } from "vitest";
import { displayWarrantyPolicy, normalizeWarrantyPolicy } from "@/lib/warranty";

describe("warranty display policy", () => {
  it("hides missing and unclassified provider values", () => {
    expect(displayWarrantyPolicy(null)).toBeNull();
    expect(displayWarrantyPolicy("end_of_day")).toBeNull();
    expect(displayWarrantyPolicy("Bảo hành theo chính sách hiện hành")).toBeNull();
  });

  it("shows a policy selected from the admin dropdown", () => {
    expect(displayWarrantyPolicy("Bảo hành 24h")).toBe("Bảo hành 24h");
    expect(displayWarrantyPolicy("Bảo hành 3 ngày")).toBe("Bảo hành 3 ngày");
    expect(displayWarrantyPolicy("Bảo hành 7 ngày")).toBe("Bảo hành 7 ngày");
    expect(displayWarrantyPolicy("Bảo hành 48h")).toBe("Bảo hành 48h");
    expect(displayWarrantyPolicy("Bảo hành 2 tháng")).toBe("Bảo hành 2 tháng");
    expect(displayWarrantyPolicy("Bảo hành 3 tháng")).toBe("Bảo hành 3 tháng");
    expect(displayWarrantyPolicy("Bảo hành 4 tháng")).toBe("Bảo hành 4 tháng");
    expect(displayWarrantyPolicy("Bảo hành full")).toBe("Bảo hành full");
  });

  it("keeps a conservative admin default", () => {
    expect(normalizeWarrantyPolicy(null)).toBe("Không bảo hành");
  });
});
