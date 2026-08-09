import { describe, expect, it } from "vitest";
import {
  actorTypeLabel,
  auditChangedFields,
  deviceTypeLabel,
  eventLabel,
  outcomeLabel,
  referrerLabel,
} from "@/lib/tracking/presentation";

describe("tracking presentation", () => {
  it("uses one Vietnamese label source for audit and activity events", () => {
    expect(eventLabel("ADMIN_MFA_SUCCESS")).toBe("Xác thực MFA thành công");
    expect(eventLabel("CUSTOMER_LOGIN_FAILURE")).toBe("Đăng nhập khách hàng thất bại");
    expect(eventLabel("PAGE_VIEW")).toBe("Xem trang");
    expect(eventLabel("PAYMENT_SUCCESS")).toBe("Thanh toán thành công");
  });

  it("normalizes actor, outcome and device terminology", () => {
    expect(actorTypeLabel("ADMIN")).toBe("Quản trị viên");
    expect(outcomeLabel("DUPLICATE")).toBe("Trùng lặp");
    expect(deviceTypeLabel("DESKTOP")).toBe("Máy tính");
  });

  it("reads changed fields from current and legacy audit metadata", () => {
    expect(auditChangedFields({ changedFields: ["status", "sell_price"] })).toEqual(["status", "sell_price"]);
    expect(auditChangedFields({ changed_fields: ["status"] })).toEqual(["status"]);
  });

  it("presents referrers without exposing internal raw URLs", () => {
    expect(referrerLabel(null)).toBe("Trực tiếp");
    expect(referrerLabel("http://localhost:3000/products")).toBe("Nội bộ");
    expect(referrerLabel("https://shop.example.com/products", "https://shop.example.com")).toBe("Nội bộ");
    expect(referrerLabel("https://www.google.com/search?q=accre")).toBe("google.com");
  });
});
