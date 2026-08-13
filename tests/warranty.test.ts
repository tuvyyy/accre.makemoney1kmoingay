import { describe, expect, it } from "vitest";
import {
  displayWarrantyPolicy,
  getWarrantyDefinition,
  normalizeWarrantyPolicy,
  resolveWarrantyWindow,
} from "@/lib/warranty";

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

  it("resolves typed warranty definitions without inventing special-policy durations", () => {
    expect(getWarrantyDefinition("Không bảo hành")).toEqual({ kind: "NONE" });
    expect(getWarrantyDefinition("Bảo hành login")).toEqual({ kind: "LOGIN" });
    expect(getWarrantyDefinition("Bảo hành 24h")).toEqual({ kind: "DURATION", durationMinutes: 1_440 });
    expect(getWarrantyDefinition("Bảo hành 7 ngày")).toEqual({ kind: "DURATION", durationMinutes: 10_080 });
    expect(getWarrantyDefinition("Bảo hành full")).toEqual({ kind: "FULL" });
  });

  it("starts warranty at delivery and calculates only known duration policies", () => {
    const deliveredAt = new Date("2026-08-12T03:00:00.000Z");
    expect(resolveWarrantyWindow("Không bảo hành", deliveredAt)).toEqual({
      startedAt: deliveredAt,
      expiresAt: deliveredAt,
    });
    expect(resolveWarrantyWindow("Bảo hành 24h", deliveredAt).expiresAt?.toISOString())
      .toBe("2026-08-13T03:00:00.000Z");
    expect(resolveWarrantyWindow("Bảo hành full", deliveredAt).expiresAt).toBeNull();
    expect(resolveWarrantyWindow("Bảo hành login", deliveredAt).expiresAt).toBeNull();
  });
});
