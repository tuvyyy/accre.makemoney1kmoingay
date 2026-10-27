import { describe, expect, it } from "vitest";
import { authFeedback } from "@/lib/client/auth-feedback";

describe("customer authentication feedback", () => {
  it("distinguishes an origin rejection from an existing account", () => {
    for (const message of ["Invalid request origin", "Cross-origin request blocked"]) {
      const feedback = authFeedback(message);
      expect(feedback.title).toContain("địa chỉ truy cập");
      expect(feedback.login).toBe(false);
      expect(feedback.message).not.toContain("đã có tài khoản");
    }
  });
  it("offers login for a duplicate account without losing the entered form", () => {
    const feedback = authFeedback("SĐT hoặc email đã được đăng ký. Vui lòng đăng nhập hoặc liên hệ shop.");
    expect(feedback.login).toBe(true);
    expect(feedback.title).toBe("Thông tin đã được đăng ký");
  });
  it("localizes network and CSRF failures and preserves validation instructions", () => {
    expect(authFeedback("Could not initialize request protection").title).toContain("làm mới");
    expect(authFeedback("Failed to fetch").title).toBe("Kết nối bị gián đoạn");
    const message = "Mã xác thực chưa đúng. Vui lòng kiểm tra lại email.";
    expect(authFeedback(message).message).toBe(message);
  });
});
