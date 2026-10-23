import { hostname } from "node:os";
import { chromium, type Browser } from "playwright";
import { database } from "../lib/database";
import { claimMonitorJob, finishMonitorJob, monitorHeartbeat } from "../lib/chatgpt-monitor/service";
import { checkChatGptSubscription } from "../lib/chatgpt-monitor/browser-check";

async function main() {
  const workerId = `chatgpt-${hostname()}`.slice(0, 100);
  let stopping = false;
  let busy = false;
  let browserReady = false;
  let browser: Browser | undefined;
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const beat = () => monitorHeartbeat(workerId, stopping ? "STOPPED" : !browserReady ? "BROWSER_UNAVAILABLE" : busy ? "BUSY" : "READY");
  const stop = () => { stopping = true; void browser?.close().catch(() => undefined); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
    browserReady = true;
    await beat();
    console.log("ChatGPT monitor ready. Checks run serially; credentials and page contents are never logged.");
    timer = setInterval(() => { void beat().catch(() => undefined); }, 25000);
    do {
      try {
        const job = await claimMonitorJob();
        if (job) {
          busy = true;
          await beat();
          const result = await checkChatGptSubscription(browser, job);
          const saved = await finishMonitorJob(job, result);
          console.log(JSON.stringify({ at: new Date().toISOString(), result: result.ok ? result.observation.plan : result.error, saved,
            ...(!result.ok && result.diagnostics ? { diagnostics: result.diagnostics } : {}) }));
          busy = false;
          await beat();
          if (!process.argv.includes("--once")) await pause(15000);
        } else if (!process.argv.includes("--once")) await pause(10000);
      } catch {
        busy = false;
        console.error("Monitor temporarily unavailable; will retry. No credentials were logged.");
        if (!process.argv.includes("--once")) await pause(30000);
      }
    } while (!stopping && !process.argv.includes("--once"));
  } catch {
    await monitorHeartbeat(workerId, "BROWSER_UNAVAILABLE").catch(() => undefined);
    console.error("Browser unavailable. On Windows install Edge; on Linux run npx playwright install chromium --with-deps.");
    process.exitCode = 1;
  } finally {
    if (timer) clearInterval(timer);
    if (browserReady) { stopping = true; await beat().catch(() => undefined); }
    await browser?.close().catch(() => undefined);
    await database().end({ timeout: 2 });
  }
}
void main();
