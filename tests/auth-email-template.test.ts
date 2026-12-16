import { describe, expect, it } from "vitest";
import { authCodeEmailHtml } from "@/lib/auth/auth-email-template";

describe("authCodeEmailHtml", () => {
  const html = authCodeEmailHtml({ title: "Đặt lại mật khẩu", intro: "Nhập mã <b>này</b>.", code: "513731", ignoreNote: "Bỏ qua." });

  it("renders each digit of the code in its own cell", () => {
    const digits = [...html.matchAll(/font-weight:bold;color:#3a2817">(\d)<\/div>/g)].map((match) => match[1]).join("");
    expect(digits).toBe("513731");
  });

  it("escapes text inputs and keeps the title", () => {
    expect(html).toContain("Đặt lại mật khẩu");
    expect(html).toContain("Nhập mã &lt;b&gt;này&lt;/b&gt;.");
    expect(html).not.toContain("<b>này</b>");
  });

  it("drops non-digit characters from the code", () => {
    expect(authCodeEmailHtml({ title: "t", intro: "i", code: "12<x>34", ignoreNote: "n" })).not.toContain("<x>");
  });
});
