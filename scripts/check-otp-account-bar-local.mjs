// Browser checks run only against the isolated OTP preview.
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const state = JSON.parse(await readFile(new URL("../.secrets/otp-portal-preview/connection.json", import.meta.url), "utf8"));
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).pathname, "/accre_otp_preview");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
const out = new URL("../artifacts/otp-portal-preview/", import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "vi-VN" });
  const csrf = await (await context.request.get(`${state.appUrl}/api/auth/csrf`)).json();
  const login = await context.request.post(`${state.appUrl}/api/auth/login`, {
    headers: { origin: state.appUrl, "x-csrf-token": csrf.token },
    data: { phone: "0900000001", password: "OtpLocalTest!2026" },
  });
  assert.equal(login.status(), 200);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`${state.appUrl}/otp`, { waitUntil: "networkidle", timeout: 120_000 });
  const bar = page.getByRole("region", { name: "Tài khoản và hạn sử dụng" });
  await bar.getByText("Khách A", { exact: true }).waitFor();
  await bar.getByText(/^Còn \d+ ngày$/).waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Email", exact: true }).inputValue(), "shared@preview.invalid");
  assert.equal(await bar.getByRole("option", { name: "only-b@preview.invalid", exact: true }).count(), 0);
  await page.screenshot({ path: fileURLToPath(new URL("account-bar-desktop.png", out)), fullPage: true });

  const [otp] = await Promise.all([
    page.waitForResponse(response => response.url() === `${state.appUrl}/api/otp` && response.request().method() === "POST"),
    page.getByRole("button", { name: "Lấy mã", exact: true }).click(),
  ]);
  assert.equal(otp.status(), 200);
  assert.match((await otp.json()).code, /^\d{6}$/);
  await page.getByText("Chờ lấy mã", { exact: true }).waitFor({ state: "hidden" });

  const select = bar.getByLabel("Acc được cấp");
  const options = await select.locator("option").evaluateAll(items => Object.fromEntries(items.map(item => [item.textContent, item.value])));
  await select.selectOption(options["expired@preview.invalid"]);
  await page.getByText("Chờ lấy mã", { exact: true }).waitFor();
  await bar.getByText("Đã hết hạn", { exact: true }).waitFor();
  assert.equal(await page.getByRole("textbox", { name: "Email", exact: true }).inputValue(), "expired@preview.invalid");
  assert.equal(await bar.getByRole("link", { name: "Liên hệ gia hạn" }).count(), 1);
  await select.selectOption(options["disabled@preview.invalid"]);
  await bar.getByText("Tạm ngừng", { exact: true }).waitFor();
  await select.selectOption(options["shared@preview.invalid"]);

  const own = await (await context.request.get(`${state.appUrl}/api/otp/accounts`)).json();
  let refreshData = { ...own, grants: own.grants.map(grant => ({ ...grant, expires_at: new Date(Date.now() + 2 * 86400000).toISOString() })) };
  await page.route("**/api/otp/accounts", route => route.fulfill({ json: refreshData }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await bar.getByText("Còn 2 ngày", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: fileURLToPath(new URL("account-bar-mobile.png", out)), fullPage: true });
  await page.setViewportSize({ width: 320, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  refreshData = { ...own, grants: [] };
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await bar.getByText(/Bạn chưa được cấp acc/).waitFor();
  await page.unroute("**/api/otp/accounts");
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await page.waitForURL(`${state.appUrl}/login`);
  assert.deepEqual(errors, []);
  console.log("PASS: customer identity, own grants only, account selection, expired/disabled/soon/empty states, live refresh, mobile widths, logout; no browser errors.");
} finally {
  await browser.close();
}
