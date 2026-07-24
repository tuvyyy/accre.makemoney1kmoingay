import { describe, expect, it } from "vitest";
import { buyerAccountLines } from "@/lib/product-providers/blackhatworld-response";

describe("BlackHatWorld purchase response", () => {
  it("reads the documented accounts string array", () => {
    expect(buyerAccountLines({ accounts: ["user|password|2fa", " second|secret "] })).toEqual([
      "user|password|2fa",
      "second|secret",
    ]);
  });

  it("keeps compatibility with structured delivered accounts", () => {
    expect(buyerAccountLines({ deliveredAccounts: [{ user: "mail", password: "pass", verifyEmail: "backup" }] })).toEqual([
      "mail|pass|backup",
    ]);
  });

  it("drops invalid and duplicate delivery values", () => {
    expect(buyerAccountLines({
      accounts: ["same|value", "", null],
      deliveredAccounts: [{ user: "same", password: "value" }],
    })).toEqual(["same|value"]);
  });
});
