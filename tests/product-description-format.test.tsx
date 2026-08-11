import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FormattedProductDescription } from "@/components/shop/FormattedProductDescription";

describe("formatted product descriptions", () => {
  it("renders supported formatting and lists", () => {
    const html = renderToStaticMarkup(
      <FormattedProductDescription value={"**Quan trọng** và *ghi chú*\n\n- Dòng một\n- Dòng hai"} />,
    );

    expect(html).toContain("<strong");
    expect(html).toContain("<em");
    expect(html).toContain("<ul");
    expect(html).toContain("Dòng hai");
  });

  it("allows safe links and does not turn unsafe content into executable markup", () => {
    const html = renderToStaticMarkup(
      <FormattedProductDescription value={"[Hướng dẫn](https://example.com/docs)\n[Không an toàn](javascript:alert(1))\n<script>alert(1)</script>"} />,
    );

    expect(html).toContain('href="https://example.com/docs"');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
