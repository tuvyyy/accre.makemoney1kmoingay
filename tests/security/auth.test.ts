import { describe, expect, it } from "vitest";
import { requireCronSecret } from "@/lib/api-auth";
import { env } from "@/lib/env";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";

describe("server authorization", () => {
  it("allows the admin bypass only in local development", () => {
    expect(isDevAdminAuthBypassEnabled("development", "true")).toBe(true);
    expect(isDevAdminAuthBypassEnabled("production", "true")).toBe(false);
    expect(isDevAdminAuthBypassEnabled("development", "false")).toBe(false);
  });

  it("requires the exact cron bearer token", () => {
    env.cronSecret = "test-cron-secret";
    expect(requireCronSecret(new Request("http://localhost/api/cron", { method: "POST" }))?.status).toBe(401);
    expect(requireCronSecret(new Request("http://localhost/api/cron", { method: "POST", headers: { authorization: "Bearer wrong" } }))?.status).toBe(401);
    expect(requireCronSecret(new Request("http://localhost/api/cron", { method: "POST", headers: { authorization: "Bearer test-cron-secret" } }))).toBeNull();
  });
});
