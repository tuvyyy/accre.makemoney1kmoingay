// Worker-side client for /api/cron/chatgpt-monitor/*. Needs only the site URL and
// CHATGPT_MONITOR_WORKER_SECRET; the site decrypts and stores everything.
import type { MonitorJob } from "./service";
import type { CheckResult } from "./types";
import type { WorkerStatus } from "./remote-protocol";
import { MIN_MONITOR_SECRET_LENGTH, signMonitorRequest, type MonitorAction } from "./worker-auth";

export type MonitorBackend = {
  claim(): Promise<MonitorJob | null>;
  finish(job: Pick<MonitorJob, "accountId" | "revision" | "leaseToken">, result: CheckResult): Promise<boolean>;
  heartbeat(id: string, status: WorkerStatus): Promise<void>;
};

export function remoteMonitorBackend(baseUrl: string, secret: string): MonitorBackend {
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("CHATGPT_MONITOR_API_URL must use https.");
  if (secret.length < MIN_MONITOR_SECRET_LENGTH) throw new Error("CHATGPT_MONITOR_WORKER_SECRET is too short.");
  async function call(action: MonitorAction, payload: unknown) {
    const body = JSON.stringify(payload ?? {});
    const response = await fetch(new URL(`/api/cron/chatgpt-monitor/${action}`, url), {
      method: "POST", body, redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { "Content-Type": "application/json", ...signMonitorRequest(secret, action, body) },
    });
    if (!response.ok) throw new Error(`Monitor API ${action} failed with HTTP ${response.status}`);
    return response.json() as Promise<Record<string, unknown>>;
  }
  return {
    async claim() { return ((await call("claim", {})).job as MonitorJob | null) ?? null; },
    async finish(job, result) {
      const safeResult = result.ok ? result : { ok: false, error: result.error };
      const { accountId, revision, leaseToken } = job;
      return (await call("finish", { job: { accountId, revision, leaseToken }, result: safeResult })).saved === true;
    },
    async heartbeat(id, status) { await call("heartbeat", { id, status }); },
  };
}
