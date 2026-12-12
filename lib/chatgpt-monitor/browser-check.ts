// Product worker only. Never imported into a Next.js route or sent to the browser.
import type { Browser, BrowserContext, Locator, Page } from "playwright";
import { generateTotpCode } from "@/lib/otp/totp-service";
import type { MonitorJob } from "./service";
import type { CheckResult, LoginDiagnostics } from "./types";
import { parseEntitlement, parsePlanEvidence } from "./plan-evidence";

export function isTrustedLoginUrl(raw: string) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && ["chatgpt.com", "auth.openai.com", "auth0.openai.com"].includes(url.hostname);
  } catch { return false; }
}

async function visible(locator: Locator) {
  return locator.first().isVisible().catch(() => false);
}
async function clickFirst(locator: Locator) {
  if (!await visible(locator)) return false;
  await locator.first().click({ timeout: 5000 });
  return true;
}
async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded").catch(() => undefined);
  await page.waitForTimeout(1000);
}
async function challenge(page: Page) {
  const text = await page.locator("body").innerText({ timeout: 3000 }).catch(() => "");
  return /verify you are human|verification required|checking your browser|unusual activity|check your (?:email|inbox)|code (?:we|was) sent|sent (?:you |a code )?to your email|xác minh bạn là con người|enable (?:javascript|js) and cookies to continue/i.test(text)
    || await visible(page.locator('iframe[src*="challenges.cloudflare.com"],iframe[title*="captcha" i]'));
}

export async function login(page: Page, job: MonitorJob, diagnostics: LoginDiagnostics): Promise<"OK" | "VERIFICATION_REQUIRED" | "LOGIN_FAILED" | "LOGIN_PAGE_UNAVAILABLE"> {
  const entry = await page.goto("https://chatgpt.com/", { waitUntil: "domcontentloaded" });
  diagnostics.initialHttpStatus = entry?.status();
  if (diagnostics.initialHttpStatus && diagnostics.initialHttpStatus >= 400) {
    diagnostics.reason = "HTTP_REJECTED";
    return "LOGIN_PAGE_UNAVAILABLE";
  }
  await settle(page);
  if (await challenge(page)) { diagnostics.reason = "VERIFICATION_REQUIRED"; return "VERIFICATION_REQUIRED"; }
  const loggedIn = page.getByRole("button", { name: /open profile menu|user menu|profile menu/i });
  if (await visible(loggedIn)) { diagnostics.stage = "SIGNED_IN"; return "OK"; }
  diagnostics.stage = "OPEN_LOGIN";
  const loginName = /^(?:log in|sign in|log in or sign up|đăng nhập)$/i;
  diagnostics.loginVisible = await visible(page.getByRole("button", { name: loginName })) || await visible(page.getByRole("link", { name: loginName }));
  if (!await clickFirst(page.getByRole("button", { name: loginName }))) await clickFirst(page.getByRole("link", { name: loginName }));
  let usedEmail = false;
  let usedPassword = false;
  let usedTotp = false;
  for (let step = 0; step < 12; step++) {
    await settle(page);
    if (!isTrustedLoginUrl(page.url())) { diagnostics.reason = "UNSUPPORTED_ORIGIN"; return "VERIFICATION_REQUIRED"; }
    if (!usedPassword && await clickFirst(page.getByRole("button", { name: /^(?:log in|continue|sign in) with (?:a )?password$|^use (?:a )?password(?: instead)?$/i }))) continue;
    if (await challenge(page)) { diagnostics.reason = "VERIFICATION_REQUIRED"; return "VERIFICATION_REQUIRED"; }
    if (await visible(loggedIn)) { diagnostics.stage = "SIGNED_IN"; return "OK"; }
    const email = page.locator('input[type="email"],input[name="username"],input[name="email"],input[autocomplete="email"]');
    const password = page.locator('input[type="password"]');
    const otp = page.locator('input[autocomplete="one-time-code"],input[name="code"]');
    diagnostics.emailVisible = await visible(email);
    diagnostics.passwordVisible = await visible(password);
    diagnostics.otpVisible = await visible(otp);
    const body = await page.locator("body").innerText();
    if (await visible(password) && !usedPassword) {
      if (page.url().startsWith("https://chatgpt.com/") || new URL(page.url()).hostname.endsWith(".openai.com")) {
        await password.first().fill(job.password);
        diagnostics.stage = "PASSWORD";
        diagnostics.passwordEntered = true;
        usedPassword = true;
      } else return "VERIFICATION_REQUIRED";
    } else if (await visible(email) && !usedEmail) {
      await email.first().fill(job.email);
      diagnostics.stage = "EMAIL";
      diagnostics.emailEntered = true;
      usedEmail = true;
    } else if (await visible(otp) && !usedTotp && /authenticator|authentication app|ứng dụng xác thực/i.test(body)) {
      // Email/SMS codes are deliberately not treated as TOTP challenges.
      const remaining = generateTotpCode(job.totp.secret, job.totp).secondsRemaining;
      if (remaining < 5) await page.waitForTimeout((remaining + 1) * 1000);
      const code = generateTotpCode(job.totp.secret, job.totp).code;
      await otp.first().fill(code);
      diagnostics.stage = "TOTP";
      diagnostics.totpEntered = true;
      usedTotp = true;
    } else if (/incorrect password|invalid password|wrong password|invalid code|wrong email or password/i.test(body)) { diagnostics.reason = "REJECTED"; return "LOGIN_FAILED"; }
    else if (await visible(otp)) { diagnostics.reason = "VERIFICATION_REQUIRED"; return "VERIFICATION_REQUIRED"; }
    else {
      if (new URL(page.url()).hostname === "chatgpt.com" && usedPassword && !await visible(password)) { diagnostics.stage = "SIGNED_IN"; return "OK"; }
      continue;
    }
    if (!isTrustedLoginUrl(page.url())) return "VERIFICATION_REQUIRED";
    if (!await clickFirst(page.locator('button[type="submit"]'))) {
      await clickFirst(page.getByRole("button", { name: /^(?:continue|log in|verify|submit|tiếp tục|đăng nhập|xác minh)$/i }));
    }
  }
  diagnostics.reason = "FORM_NOT_COMPLETED";
  return !usedEmail && !usedPassword && !diagnostics.loginVisible ? "LOGIN_PAGE_UNAVAILABLE" : "LOGIN_FAILED";
}

export async function readSettings(page: Page, job: MonitorJob) {
  const emailPattern = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  let identityVerified = false;
  const profile = page.getByRole("button", { name: /open profile menu|user menu|profile menu/i });
  if (await clickFirst(profile)) {
    const menu = page.getByRole("menu").first();
    const menuText = await visible(menu) ? await menu.innerText() : "";
    identityVerified = (menuText.match(emailPattern) || []).some((email) => email.toLowerCase() === job.email);
    await page.keyboard.press("Escape");
  }
  // Settings links only open read-only panels. No manage/cancel/upgrade actions.
  await page.goto("https://chatgpt.com/#settings/Account", { waitUntil: "domcontentloaded" });
  await settle(page);
  if (new URL(page.url()).hostname !== "chatgpt.com") return null;
  if (!await visible(page.getByRole("dialog"))) {
    await clickFirst(page.getByRole("button", { name: /open profile menu|user menu|profile menu/i }));
    if (!await clickFirst(page.getByRole("menuitem", { name: /^settings$/i }))) await clickFirst(page.getByRole("button", { name: /^settings$/i }));
    await settle(page);
  }
  const dialog = page.getByRole("dialog").first();
  if (!await visible(dialog)) return null;
  if (!await clickFirst(dialog.getByRole("tab", { name: /^account$/i }))) await clickFirst(dialog.getByRole("button", { name: /^account$/i }));
  await settle(page);
  // This scoped panel must contain the expected email AND an explicit current plan.
  const accountText = await dialog.innerText();
  const accountObservation = parsePlanEvidence(`${identityVerified ? job.email + "\n" : ""}${accountText}`, job.email);
  if (accountObservation) return accountObservation;
  // Some versions move plan details into Billing/Subscription. Keep identity evidence from Account.
  if (!identityVerified && !(accountText.match(emailPattern) || []).some((email) => email.toLowerCase() === job.email)) return null;
  const switched = await clickFirst(dialog.getByRole("tab", { name: /^(?:billing|subscription)$/i }))
    || await clickFirst(dialog.getByRole("button", { name: /^(?:billing|subscription)$/i }));
  if (!switched) return null;
  await settle(page);
  return parsePlanEvidence(`${job.email}\n${await dialog.innerText()}`, job.email);
}

// The access token stays inside the page; only the email and entitlement JSON
// come back to the worker. Read-only GET requests against the account itself.
export async function readEntitlement(page: Page, job: MonitorJob) {
  if (new URL(page.url()).origin !== "https://chatgpt.com") return null;
  const raw = await page.evaluate(async () => {
    const session = await fetch("/api/auth/session", { credentials: "include" }).then((r) => r.ok ? r.json() : null).catch(() => null);
    if (!session?.accessToken) return null;
    const accounts = await fetch("/backend-api/accounts/check/v4-2023-04-27", {
      credentials: "include", headers: { Authorization: `Bearer ${session.accessToken}` },
    }).then((r) => r.ok ? r.json() : null).catch(() => null);
    return { email: session.user?.email ?? null, accounts };
  }).catch(() => null);
  return parseEntitlement(raw, job.email);
}

export async function readPlan(page: Page, job: MonitorJob) {
  return await readEntitlement(page, job) ?? await readSettings(page, job);
}

export async function checkChatGptSubscription(browser: Browser, job: MonitorJob): Promise<CheckResult> {
  let context: BrowserContext | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const diagnostics: LoginDiagnostics = { stage: "START", reason: "IN_PROGRESS", emailEntered: false, passwordEntered: false, totpEntered: false,
    emailVisible: false, passwordVisible: false, otpVisible: false, loginVisible: false };
  try {
    context = await browser.newContext({ locale: "en-US", storageState: job.storageState as Awaited<ReturnType<BrowserContext["storageState"]>> | undefined });
    context.setDefaultTimeout(8000);
    context.setDefaultNavigationTimeout(20000);
    deadline = setTimeout(() => { timedOut = true; void context?.close().catch(() => undefined); }, 100000);
    const page = await context.newPage();
    const result = await login(page, job, diagnostics);
    if (result !== "OK") return { ok: false, error: result, diagnostics };
    diagnostics.stage = "SETTINGS";
    const observation = await readPlan(page, job);
    if (!observation) { diagnostics.reason = "PLAN_NOT_RECOGNIZED"; return { ok: false, error: "UNRECOGNIZED_PLAN", diagnostics }; }
    return { ok: true, observation, storageState: await context.storageState() };
  } catch {
    diagnostics.reason = "EXCEPTION";
    return { ok: false, error: timedOut ? "TIMEOUT" : "CHECK_FAILED", diagnostics };
  } finally {
    if (deadline) clearTimeout(deadline);
    await context?.close().catch(() => undefined);
  }
}
