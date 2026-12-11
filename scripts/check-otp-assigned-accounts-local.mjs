// Exercise only the disposable local preview and its fake customer accounts.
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
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(20_000);
  await page.goto(`${state.appUrl}/otp`, { waitUntil: "networkidle", timeout: 120_000 });
  await page.waitForURL(`${state.appUrl}/login`);
  assert.equal(page.url(), `${state.appUrl}/login`, "Unsigned visitors must sign in before viewing assigned accounts.");
  await page.locator('input[name="contact"]').fill("0900000002");
  await page.locator('input[name="password"]').fill("OtpLocalTest!2026");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL(`${state.appUrl}/otp`);
  const own = await (await context.request.get(`${state.appUrl}/api/otp/accounts`)).json();
  assert.equal(own.grants.length, 2);
  const select = page.getByRole("combobox", { name: "Tài khoản lấy OTP", exact: true });
  await select.waitFor();
  const initialId = await select.inputValue();
  assert.ok(own.grants.some(grant => grant.id === initialId));
  assert.equal(await page.locator('input[type="email"]').count(), 0);
  assert.equal(await select.locator('option:not([value=""])').count(), 2);
  assert.equal(await select.locator('option').filter({ hasText: "expired@preview.invalid" }).count(), 0);
  await page.getByText(/^Còn \d+ ngày sử dụng$/).waitFor();
  const getCode = page.getByRole("button", { name: "Lấy mã", exact: true });
  assert.equal(await getCode.isEnabled(), true);
  const [otp] = await Promise.all([
    page.waitForResponse(response => response.url() === `${state.appUrl}/api/otp` && response.request().method() === "POST"),
    getCode.click(),
  ]);
  assert.equal(otp.status(), 200);
  assert.match((await otp.json()).code, /^\d{6}$/);
  assert.equal(otp.request().postDataJSON().email, own.grants.find(grant => grant.id === initialId).email);
  await page.getByText("Chờ lấy mã", { exact: true }).waitFor({ state: "hidden" });
  const second = own.grants.find(grant => grant.id !== initialId);
  await select.selectOption(second.id);
  await page.getByText("Chờ lấy mã", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Sao chép", exact: true }).isEnabled(), false);

  let refreshData = { ...own, grants: own.grants.map(grant => ({ ...grant, expires_at: new Date(Date.now() + (grant.id === second.id ? 2 : 7) * 86400000).toISOString() })) };
  await page.route("**/api/otp/accounts", route => route.fulfill({ json: refreshData }));
  const refresh = async () => {
    const response = page.waitForResponse(`${state.appUrl}/api/otp/accounts`);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await response;
  };
  await refresh();
  await page.getByText("Còn 2 ngày sử dụng", { exact: true }).waitFor();
  await select.selectOption(initialId);
  await page.getByText("Còn 7 ngày sử dụng", { exact: true }).waitFor();
  await select.selectOption(second.id);
  await page.getByText("Còn 2 ngày sử dụng", { exact: true }).waitFor();
  await getCode.waitFor({ state: "visible" });
  await page.screenshot({ path: fileURLToPath(new URL("assigned-accounts-desktop.png", out)), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: fileURLToPath(new URL("assigned-accounts-mobile.png", out)), fullPage: true });
  await page.setViewportSize({ width: 320, height: 740 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  refreshData = { ...own, grants: [{ ...second, expires_at: new Date(Date.now() - 1).toISOString() }] };
  await refresh();
  await page.getByText("Đã hết hạn sử dụng", { exact: true }).waitFor();
  assert.equal(await getCode.isEnabled(), false);
  assert.equal(await select.inputValue(), second.id);
  refreshData = { ...own, grants: [{ ...second, account_status: "DISABLED" }] };
  await refresh();
  await page.getByText("Tạm ngừng", { exact: true }).waitFor();
  assert.equal(await getCode.isEnabled(), false);
  refreshData = { ...own, grants: [] };
  await refresh();
  await page.getByText("Liên hệ shop để được cấp tài khoản", { exact: true }).waitFor();
  assert.equal(await select.isEnabled(), false);
  assert.equal(await getCode.isEnabled(), false);
  assert.deepEqual(errors, []);
  console.log("PASS: anonymous OTP redirects to login; actual login form leads to assigned-account autofill; no editable email; two accounts with separate remaining days; OTP uses selected account; switching clears old code; expiry/disabled/empty states; desktop and mobile.");
} finally {
  await browser.close();
}
