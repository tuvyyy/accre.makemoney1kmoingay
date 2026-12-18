import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), retry: vi.fn(), process: vi.fn(), after: [] as (() => Promise<void>)[],
}));
vi.mock("next/server", async original => ({
  ...await original<object>(), after: (fn: () => Promise<void>) => { mocks.after.push(fn); },
}));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/services/fulfillment-job-service", () => ({ retryFulfillmentJob: mocks.retry }));
vi.mock("@/lib/services/fulfillment-follow-through", () => ({ processFulfillmentJobUntilSettled: mocks.process }));

import { POST } from "@/app/api/admin/orders/[code]/retry-fulfillment/route";

const call = () => POST(new Request("https://example.com", { method: "POST" }), { params: Promise.resolve({ code: "DH1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.after.length = 0;
  mocks.auth.mockResolvedValue(null);
});

it("starts delivery right after an admin queues the order", async () => {
  mocks.retry.mockResolvedValue({ ok: true, code: "RETRY_QUEUED", jobId: "job-1", message: "ok" });
  expect((await call()).status).toBe(200);
  expect(mocks.after).toHaveLength(1);
  await mocks.after[0]();
  expect(mocks.process).toHaveBeenCalledExactlyOnceWith("job-1", "ADMIN_QUEUE_KICK");
});

it("does not start delivery when queuing was refused", async () => {
  mocks.retry.mockResolvedValue({ ok: false, code: "AUTOMATION_DISABLED", message: "off" });
  await call();
  expect(mocks.after).toHaveLength(0);
});

it("keeps the re-authentication requirement", async () => {
  mocks.auth.mockResolvedValue(new Response(null, { status: 401 }));
  expect((await call()).status).toBe(401);
  expect(mocks.retry).not.toHaveBeenCalled();
});

it("wakes the worker for jobs without a next attempt time", () => {
  const sql = readFileSync("supabase/migrations/085_fulfillment_jobs_due_now.sql", "utf8");
  expect(sql).toContain("next_attempt_at is null or next_attempt_at <= now()");
  expect(sql).toContain("alter column next_attempt_at set default now()");
});
