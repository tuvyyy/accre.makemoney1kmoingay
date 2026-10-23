import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ end: vi.fn().mockResolvedValue(undefined), retryEnd: vi.fn().mockResolvedValue(undefined), create: vi.fn(), after: vi.fn() }));
vi.mock("postgres", () => ({ default: mocks.create }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/env", () => ({ env: { databaseUrl: "postgres://test.invalid/db", databasePoolSize: 5 } }));
import { database, withDatabaseReadRetry } from "@/lib/database";
import { env } from "@/lib/env";

describe("shared database read isolation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    globalThis.__appSql = undefined;
    globalThis.__appSqlVersion = undefined;
    mocks.create.mockReset();
    mocks.create.mockReturnValueOnce({ end: mocks.end }).mockReturnValue({ end: mocks.retryEnd });
    env.databaseUrl = "postgres://test.invalid/db";
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    globalThis.__appSql = undefined;
    globalThis.__appSqlVersion = undefined;
  });

  it("retries a slow read on a fresh client without cancelling or closing concurrent work", async () => {
    const cancel = vi.fn();
    const slowQuery = Object.assign(new Promise<string>(() => {}), { cancel });
    const read = vi.fn().mockReturnValueOnce(slowQuery).mockResolvedValueOnce("recovered");
    const slow = withDatabaseReadRetry(read);
    const slowCheck = expect(slow).resolves.toBe("recovered");
    await vi.advanceTimersByTimeAsync(500);
    let finishOther!: (value: string) => void;
    const other = withDatabaseReadRetry(() => new Promise<string>((resolve) => { finishOther = resolve; }));
    await vi.advanceTimersByTimeAsync(7500);
    expect(cancel).not.toHaveBeenCalled();
    expect(mocks.end).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(75);
    finishOther("unaffected");
    await expect(other).resolves.toBe("unaffected");
    await slowCheck;
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.retryEnd).toHaveBeenCalledWith({ timeout: 1 });
  });

  it("retries a transient connection failure once without destroying concurrent work", async () => {
    const read = vi.fn().mockRejectedValueOnce(Object.assign(new Error("reset"), { code: "ECONNRESET" })).mockResolvedValueOnce("ok");
    const result = withDatabaseReadRetry(read);
    await vi.advanceTimersByTimeAsync(75);
    await expect(result).resolves.toBe("ok");
    expect(read).toHaveBeenCalledTimes(2);
    expect(mocks.end).not.toHaveBeenCalled();
  });

  it("does not retry a database permission error", async () => {
    const read = vi.fn().mockRejectedValue(Object.assign(new Error("denied"), { code: "42501" }));
    await expect(withDatabaseReadRetry(read)).rejects.toMatchObject({ code: "42501" });
    expect(read).toHaveBeenCalledOnce();
    expect(mocks.end).not.toHaveBeenCalled();
  });

  it("recovers a server statement timeout with a fresh connection", async () => {
    const read = vi.fn().mockRejectedValueOnce(Object.assign(new Error("statement timeout"), { code: "57014" })).mockResolvedValueOnce("ok");
    const result = withDatabaseReadRetry(read);
    await vi.advanceTimersByTimeAsync(75);
    await expect(result).resolves.toBe("ok");
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.end).not.toHaveBeenCalled();
    expect(mocks.retryEnd).toHaveBeenCalledOnce();
  });

  it("lets idle sockets close before a Vercel instance suspends", async () => {
    vi.stubEnv("VERCEL", "1");
    env.databaseUrl = "postgres://aws-0-test.pooler.supabase.com:6543/postgres?sslmode=require";
    database();
    expect(new URL(mocks.create.mock.calls[0][0]).port).toBe("5432");
    expect(mocks.create.mock.calls[0][1]).toMatchObject({ idle_timeout: 5, max: 2 });
    const cleanup = mocks.after.mock.calls[0][0]() as Promise<void>;
    let complete = false;
    void cleanup.then(() => { complete = true; });
    await vi.advanceTimersByTimeAsync(5000);
    expect(complete).toBe(false);
    await vi.advanceTimersByTimeAsync(250);
    await cleanup;
    expect(complete).toBe(true);
  });
});
