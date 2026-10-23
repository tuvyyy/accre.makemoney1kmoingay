// Interactive product helper: the account owner signs in and resolves any
// verification directly. This helper never fills credentials or solves a challenge.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser } from "playwright";
import { database } from "../lib/database";
import { claimInteractiveMonitorJob, finishMonitorJob } from "../lib/chatgpt-monitor/service";
import { readSettings } from "../lib/chatgpt-monitor/browser-check";
import { parseInteractiveControl } from "../lib/chatgpt-monitor/interactive-control";

async function main() {
  const accountId = process.argv.find((arg) => arg.startsWith("--account-id="))?.slice(13);
  if (!accountId || !/^[0-9a-f-]{36}$/i.test(accountId)) throw new Error("A valid --account-id is required.");
  const controlPath = path.resolve(".secrets", `chatgpt-connect-${accountId}.control.json`);
  const statusPath = path.resolve(".secrets", `chatgpt-connect-${accountId}.status.json`);
  const status = (state: string, extra: Record<string, unknown> = {}) => {
    writeFileSync(statusPath, JSON.stringify({ state, at: new Date().toISOString(), ...extra }));
    console.log(JSON.stringify({ state, ...extra }));
  };
  const job = await claimInteractiveMonitorJob(accountId);
  if (!job) { status("ACCOUNT_BUSY_OR_UNAVAILABLE"); await database().end({ timeout: 2 }); return; }
  let browser: Browser | undefined;
  let finished = false;
  let initialStatus: number | undefined;
  try {
    browser = await chromium.launch({ headless: false, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
    const context = await browser.newContext({ locale: "en-US", viewport: null });
    context.setDefaultTimeout(10000);
    context.setDefaultNavigationTimeout(20000);
    const page = await context.newPage();
    const entry = await page.goto("https://chatgpt.com/", { waitUntil: "domcontentloaded" });
    initialStatus = entry?.status();
    status("WAITING_FOR_OWNER_SIGN_IN", { initialHttpStatus: initialStatus });
    // Each check requires a fresh explicit control message after the owner says
    // authentication is complete. No automatic retry around access restrictions.
    let lastControl = "";
    try { lastControl = readFileSync(controlPath, "utf8"); } catch { /* No previous signal. */ }
    const deadline = Date.now() + 18 * 60 * 1000;
    while (Date.now() < deadline && browser.isConnected() && !page.isClosed()) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      let control = "";
      try { control = readFileSync(controlPath, "utf8"); } catch { continue; }
      if (!control || control === lastControl || control.length > 1024) continue;
      lastControl = control;
      const action = parseInteractiveControl(control);
      if (action === "cancel") break;
      if (action !== "check") continue;
      try {
      const origin = new URL(page.url()).origin;
      const signedIn = origin === "https://chatgpt.com" && (
        await page.getByRole("button", { name: /open profile menu|user menu|profile menu/i }).first().isVisible().catch(() => false)
        || await page.getByRole("dialog").first().isVisible().catch(() => false)
      );
      if (!signedIn) { status("SIGN_IN_NOT_CONFIRMED"); continue; }
      status("READING_ACCOUNT_SETTINGS");
      const observation = await readSettings(page, job);
      if (!observation) { status("PLAN_NOT_RECOGNIZED"); continue; }
      const saved = await finishMonitorJob(job, { ok: true, observation, storageState: await context.storageState() });
      finished = true;
      status(saved ? "COMPLETE" : "STALE_RESULT_DISCARDED", { plan: observation.plan, periodEnd: observation.periodEnd, periodKind: observation.periodKind });
      break;
      } catch {
        // Keep the owner's authenticated browser alive if a selector/read fails.
        // A new explicit check signal can retry without another sign-in.
        status("READ_FAILED_BROWSER_KEPT_OPEN");
      }
    }
  } catch {
    status("CONNECT_FAILED");
    process.exitCode = 1;
  } finally {
    if (!finished) {
      await finishMonitorJob(job, { ok: false, error: initialStatus && initialStatus >= 400 ? "LOGIN_PAGE_UNAVAILABLE" : "VERIFICATION_REQUIRED" }).catch(() => undefined);
      status("NOT_VERIFIED");
    }
    await browser?.close().catch(() => undefined);
    await database().end({ timeout: 2 });
  }
}
void main().catch(() => { console.error("Connection helper could not start. No credentials were logged."); process.exitCode = 1; });
