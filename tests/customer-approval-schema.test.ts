import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: () => mocks.query }));
import { hasCustomerApprovalSchema } from "@/lib/auth/customer-approval-schema";

afterEach(() => {
  globalThis.__customerApprovalSchemaAvailable = undefined;
  mocks.query.mockReset();
});

it("discovers a newly applied approval migration without restarting a warm instance", async () => {
  mocks.query.mockResolvedValueOnce([{ available: false }]);
  mocks.query.mockResolvedValueOnce([{ available: true }]);
  expect(await hasCustomerApprovalSchema()).toBe(false);
  expect(await hasCustomerApprovalSchema()).toBe(true);
  expect(await hasCustomerApprovalSchema()).toBe(true);
  expect(mocks.query).toHaveBeenCalledTimes(2);
});
