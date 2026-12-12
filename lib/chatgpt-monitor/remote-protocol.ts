import type { CheckResult, MonitorError } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERRORS: MonitorError[] = ["VERIFICATION_REQUIRED", "LOGIN_FAILED", "LOGIN_PAGE_UNAVAILABLE", "UNRECOGNIZED_PLAN",
  "ACCOUNT_MISMATCH", "TIMEOUT", "CHECK_FAILED", "KEY_UNAVAILABLE", "BROWSER_UNAVAILABLE"];
export const WORKER_STATUSES = ["READY", "BUSY", "BROWSER_UNAVAILABLE", "STOPPED"] as const;
export type WorkerStatus = (typeof WORKER_STATUSES)[number];

type JobReference = { accountId: string; revision: string; leaseToken: string };
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

// Strict allow-list for results posted by the worker. Diagnostics are dropped:
// they are never stored, and nothing else may reach the database.
export function parseFinishBody(raw: unknown): { job: JobReference; result: CheckResult } | null {
  if (!isRecord(raw) || !isRecord(raw.job) || !isRecord(raw.result)) return null;
  const { accountId, revision, leaseToken } = raw.job;
  if (![accountId, revision, leaseToken].every((value) => typeof value === "string" && UUID.test(value))) return null;
  const job = { accountId, revision, leaseToken } as JobReference;
  const result = raw.result;
  if (result.ok === false) {
    return typeof result.error === "string" && (ERRORS as string[]).includes(result.error)
      ? { job, result: { ok: false, error: result.error as MonitorError } } : null;
  }
  if (result.ok !== true || !isRecord(result.observation) || !isRecord(result.storageState)) return null;
  const { plan, periodEnd, periodKind } = result.observation;
  if (plan !== "PLUS" && plan !== "PRO" && plan !== "FREE") return null;
  if (periodKind !== null && periodKind !== "RENEWAL" && periodKind !== "EXPIRY") return null;
  if (periodEnd !== null && (typeof periodEnd !== "string" || !Number.isFinite(Date.parse(periodEnd)))) return null;
  return { job, result: { ok: true, observation: { plan, periodEnd: periodEnd ? new Date(periodEnd).toISOString() : null, periodKind },
    storageState: result.storageState } };
}

export function parseHeartbeatBody(raw: unknown): { id: string; status: WorkerStatus } | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !/^[\w.-]{1,100}$/.test(raw.id)) return null;
  return (WORKER_STATUSES as readonly unknown[]).includes(raw.status) ? { id: raw.id, status: raw.status as WorkerStatus } : null;
}
