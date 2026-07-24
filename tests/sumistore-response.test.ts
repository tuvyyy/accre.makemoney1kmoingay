import { describe, expect, it } from "vitest";
import { sumistoreDeliveryContent } from "@/lib/product-providers/sumistore-response";

describe("Sumistore delivery response", () => {
  it("keeps TXT while exposing email, password, and 2FA", () => {
    expect(sumistoreDeliveryContent({
      accounts: [{
        email: "buyer@example.com",
        password: "secret-pass",
        raw: "buyer@example.com|secret-pass|JBSWY3DPEHPK3PXP",
      }],
      raw_accounts: ["buyer@example.com|secret-pass|JBSWY3DPEHPK3PXP"],
    })).toBe([
      "Email: buyer@example.com",
      "Mật khẩu: secret-pass",
      "2FA: JBSWY3DPEHPK3PXP",
      "TXT: buyer@example.com|secret-pass|JBSWY3DPEHPK3PXP",
    ].join("\n"));
  });
});
