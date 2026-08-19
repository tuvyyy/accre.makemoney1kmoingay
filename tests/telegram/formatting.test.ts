import { describe, expect, it } from "vitest";
import {
  escapeTelegramHtml,
  formatTelegramDescription,
  stripLeadingProductDescriptionHeading,
  truncateTelegramMultiline,
} from "@/lib/telegram/formatting";

describe("Telegram description formatting", () => {
  it("preserves headings, emphasis, bullets, numbered lists and line breaks", () => {
    const formatted = formatTelegramDescription([
      "## THÔNG TIN SẢN PHẨM",
      "",
      "- Hàng **full quota**",
      "1. Đăng nhập bằng *email*",
    ].join("\n"));

    expect(formatted).toContain("<b>THÔNG TIN SẢN PHẨM</b>");
    expect(formatted).toContain("&#8226; Hàng <b>full quota</b>");
    expect(formatted).toContain("1. Đăng nhập bằng <i>email</i>");
    expect(formatted.split("\n")).toHaveLength(4);
  });

  it("escapes arbitrary HTML and only links safe HTTP URLs", () => {
    const formatted = formatTelegramDescription([
      "<script>alert('x')</script> & dữ liệu",
      "[Hướng dẫn](https://example.com/path?a=1&b=2)",
      "[Không an toàn](javascript:alert(1))",
    ].join("\n"));

    expect(formatted).toContain("&lt;script&gt;");
    expect(formatted).toContain("&amp; dữ liệu");
    expect(formatted).toContain('<a href="https://example.com/path?a=1&amp;b=2">Hướng dẫn</a>');
    expect(formatted).not.toContain('href="javascript:');
  });

  it("removes malformed repeated markers and truncates multiline source safely", () => {
    const malformed = formatTelegramDescription("*** **Tiêu đề****\n- Nội dung");
    expect(malformed).not.toContain("***");
    expect(malformed).toContain("Tiêu đề");

    const truncated = truncateTelegramMultiline("Dòng một\nDòng hai\nDòng ba", 18);
    expect(truncated).toContain("\n");
    expect(truncated.endsWith("...")).toBe(true);
  });

  it("escapes product names with Telegram HTML control characters", () => {
    expect(escapeTelegramHtml("A & B <VIP>")).toBe("A &amp; B &lt;VIP&gt;");
  });

  it("removes only the duplicated leading product-information heading", () => {
    const source = "***\n**THÔNG TIN SẢN PHẨM****\n\n- Dòng một\n- Dòng hai";
    const formatted = formatTelegramDescription(stripLeadingProductDescriptionHeading(source));

    expect(formatted).not.toContain("THÔNG TIN SẢN PHẨM");
    expect(formatted).toContain("&#8226; Dòng một");
    expect(formatted).toContain("&#8226; Dòng hai");
  });
});
