import { afterEach, expect, it, vi } from "vitest";
import { customerApprovalRequired } from "@/lib/auth/customer-approval-policy";

afterEach(() => vi.unstubAllEnvs());
it("requires approval by default and disables it only for explicit false", () => {
  for (const flag of [undefined, "", "true", "FALSE", "0"]) {
    vi.stubEnv("CUSTOMER_APPROVAL_REQUIRED", flag);
    expect(customerApprovalRequired()).toBe(true);
  }
  vi.stubEnv("CUSTOMER_APPROVAL_REQUIRED", "false");
  expect(customerApprovalRequired()).toBe(false);
});
