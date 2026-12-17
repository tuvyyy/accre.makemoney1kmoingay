import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ execFile: vi.fn(), audit: vi.fn(), sql: Object.assign(vi.fn(), { json: vi.fn() }) }));
vi.mock("node:child_process", () => ({ execFile: mocks.execFile }));
vi.mock("@/lib/database", () => ({ database: () => mocks.sql }));
vi.mock("@/lib/security/audit", () => ({ writeAuditLog: mocks.audit }));
vi.mock("@/lib/env", () => ({ env: {} }));

import { runProviderSyncScript } from "@/lib/services/provider-sync-service";

const sync = () => runProviderSyncScript({
  providerCode: "NASTELE", providerId: "fixture", scriptName: "sync-nastele.mjs", supportsSyncStatus: true,
});

function result(stderr = "") {
  mocks.execFile.mockImplementationOnce((_file, _args, _opts, done) => {
    done(stderr ? new Error("failed") : null, stderr ? "" : "Synced 2 Nastele products.", stderr);
    return { unref() {} };
  });
}

beforeEach(() => { vi.useFakeTimers(); vi.resetAllMocks(); });
afterEach(() => { vi.useRealTimers(); });

it("waits for idle connections to close before retrying a rejected sync", async () => {
  result("Nastele sync failed: Database error 53300");
  result();
  const pending = sync();
  await vi.advanceTimersByTimeAsync(5999);
  expect(mocks.execFile).toHaveBeenCalledTimes(1);
  expect(mocks.sql).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toMatchObject({ ok: true, productsSynced: 2 });
  expect(mocks.execFile).toHaveBeenCalledTimes(2);
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: "SUCCESS" }));
});

it("retries only once and keeps the database role out of the failure message", async () => {
  result("too many connections for role internal_role");
  result("too many connections for role internal_role");
  const pending = sync();
  await vi.runAllTimersAsync();
  const response = await pending;
  expect(response.ok).toBe(false);
  expect(response.message).not.toContain("internal_role");
  expect(mocks.execFile).toHaveBeenCalledTimes(2);
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: "FAILURE" }));
});

it("does not repeat a rejected catalog", async () => {
  result("Invalid catalog");
  expect(await sync()).toMatchObject({ ok: false });
  expect(mocks.execFile).toHaveBeenCalledTimes(1);
});
