import { describe, expect, it } from "vitest";
import { parseDeliveryContent } from "@/lib/delivery-content";

describe("delivery content parser", () => {
  it("parses labeled Sumistore credentials", () => {
    const fields = parseDeliveryContent([
      "Email: buyer@example.com",
      "Mật khẩu: secret-pass",
      "2FA: JBSWY3DPEHPK3PXP",
      "TXT: buyer@example.com|secret-pass|JBSWY3DPEHPK3PXP",
    ].join("\n"));

    expect(fields.account).toBe("buyer@example.com");
    expect(fields.password).toBe("secret-pass");
    expect(fields.twoFactor).toBe("JBSWY3DPEHPK3PXP");
    expect(fields.txt).toBe("buyer@example.com|secret-pass|JBSWY3DPEHPK3PXP");
  });

  it("keeps a raw pipe-delimited account as TXT", () => {
    const fields = parseDeliveryContent("buyer@example.com|secret-pass|2fa-secret");

    expect(fields.twoFactor).toBe("2fa-secret");
    expect(fields.txt).toBe("buyer@example.com|secret-pass|2fa-secret");
  });
});
