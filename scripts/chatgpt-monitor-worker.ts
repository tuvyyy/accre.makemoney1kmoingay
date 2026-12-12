import { hostname } from "node:os";
import { chromium, type Browser } from "playwright";
import { checkChatGptSubscription } from "../lib/chatgpt-monitor/browser-check";
import { remoteMonitorBackend, type MonitorBackend } from "../lib/chatgpt-monitor/remote-client";

// Preferred: CHATGPT_MONITOR_API_URL + CHATGPT_MONITOR_WORKER_SECRET (the site
// holds the database and keys). Fallback: direct DATABASE_URL + encryption keys.
async function selectBackend(): Promise<{ backend: MonitorBackend; close: () => Promise<void> } | null> {
  const apiUrl = process.env.CHATGPT_MONITOR_API_URL?.trim();
  if (apiUrl) {
    try {
      return { backend: remoteMonitorBackend(apiUrl, process.env.CHATGPT_MONITOR_WORKER_SECRET ?? ""), close: async () => undefined };
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Invalid monitor API settings.");
      return null;
    }
  }
  const { database } = await import("../lib/database");
  const service = await import("../lib/chatgpt-monitor/service");
  try { database(); } catch {
    console.error("Set CHATGPT_MONITOR_API_URL and CHATGPT_MONITOR_WORKER_SECRET in .env.local (or a valid DATABASE_URL).");
    return null;
  }
  return {
    backend: { claim: service.claimMonitorJob, finish: service.finishMonitorJob, heartbeat: service.monitorHeartbeat },
    close: () => database().end({ timeout: 2 }).catch(() => undefined),
  };
}

async function main() {
  const once = process.argv.includes("--once");
  const selected = await selectBackend();
  if (!selected) { process.exitCode = 1; return; }
  const { backend, close } = selected;
  const workerId = `chatgpt-${hostname()}`.replace(/[^\w.-]/g, "-").slice(0, 100);
  let stopping = false;
  let busy = false;
  let browserReady = false;
  let browser: Browser | undefined;
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const beat = () => backend.heartbeat(workerId, stopping ? "STOPPED" : !browserReady ? "BROWSER_UNAVAILABLE" : busy ? "BUSY" : "READY");
  const stop = () => { stopping = true; void browser?.close().catch(() => undefined); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    try {
      browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
    } catch {
      await backend.heartbeat(workerId, "BROWSER_UNAVAILABLE").catch(() => undefined);
      console.error("Browser unavailable. On Windows install Edge; on Linux run npx playwright install chromium --with-deps.");
      process.exitCode = 1;
      return;
    }
    browserReady = true;
    try { await beat(); } catch (error) {
      console.error(`Cannot reach the monitor backend: ${error instanceof Error ? error.message : "unknown error"}`);
      process.exitCode = 1;
      return;
    }
    console.log("ChatGPT monitor ready. Checks run serially; credentials and page contents are never logged.");
    timer = setInterval(() => { void beat().catch(() => undefined); }, 25000);
    do {
      try {
        const job = await backend.claim();
        if (job) {
          busy = true;
          await beat();
          const result = await checkChatGptSubscription(browser, job);
          const saved = await backend.finish(job, result);
          console.log(JSON.stringify({ at: new Date().toISOString(), result: result.ok ? result.observation.plan : result.error, saved,
            ...(result.ok ? { periodEnd: result.observation.periodEnd, periodKind: result.observation.periodKind } : {}),
            ...(!result.ok && result.diagnostics ? { diagnostics: result.diagnostics } : {}) }));
          busy = false;
          await beat();
          if (!once) await pause(15000);
        } else if (once) console.log("No account is due for a check right now.");
        else await pause(10000);
      } catch {
        busy = false;
        console.error("Monitor temporarily unavailable; will retry. No credentials were logged.");
        if (!once) await pause(30000);
      }
    } while (!stopping && !once);
  } finally {
    if (timer) clearInterval(timer);
    if (browserReady) { stopping = true; await beat().catch(() => undefined); }
    await browser?.close().catch(() => undefined);
    await close();
  }
}
void main();
