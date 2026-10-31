import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const state = JSON.parse(await readFile(".secrets/otp-portal-preview/connection.json", "utf8"));
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await context.addCookies([{ name: "admin_csrf", value: "local-auth-test-csrf", url: state.appUrl }]);
  const page = await context.newPage(); const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  let mode = "reauth", attempts = 0, reveals = 0, logoutAttempts = 0;
  await page.route("**/api/admin/otp/sheet", async route => {
    const request = route.request();
    if (request.method() !== "POST" || request.postDataJSON()?.action !== "REVEAL") return route.continue();
    reveals++;
    if (mode === "reauth") return route.fulfill({ status: 403, json: { code: "REAUTH_REQUIRED", message: "Recent re-authentication required" } });
    if (mode === "expired") return route.fulfill({ status: 401, json: { code: "ADMIN_SESSION_EXPIRED" } });
    return route.continue();
  });
  // Exercise the browser's auth UX using synthetic credentials, without creating a real admin session.
  await page.route("**/api/admin/auth/reauth", async route => {
    assert.equal(route.request().headers()["x-csrf-token"], "local-auth-test-csrf");
    assert.deepEqual(route.request().postDataJSON(), { password: "FakeAdminTestOnly!", token: "123456" });
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 401, json: { code: "REAUTH_FAILED" } });
    mode = "verified";
    return route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.route("**/api/admin/auth/logout", async route => {
    assert.equal(route.request().method(), "POST");
    assert.equal(route.request().headers()["x-csrf-token"], "local-auth-test-csrf");
    logoutAttempts++;
    return route.fulfill({ status: logoutAttempts === 1 ? 403 : 200, json: { ok: logoutAttempts > 1 } });
  });
  await page.goto(`${state.appUrl}/admin/otp`, { waitUntil: "networkidle", timeout: 120000 });
  const group = page.locator(`tbody[data-account-id="${state.accounts["shared@preview.invalid"]}"]`);
  assert.equal(await group.locator("svg.lucide-copy").count(), 0);
  const clipboard = { value: "" };
  await page.exposeFunction("recordLocalCopy", text => { clipboard.value = text; });
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: text => window.recordLocalCopy(text) } }));
  await group.getByRole("button", { name: /^Sao chép Email acc/ }).click();
  assert.equal(clipboard.value, "shared@preview.invalid");
  await group.getByRole("button", { name: /^Xem 2FA acc/ }).click();
  const dialog = page.getByRole("dialog", { name: "Xác thực lại để xem Pass / 2FA" });
  await dialog.waitFor();
  assert.ok((await dialog.textContent()).includes("vẫn còn hiệu lực"));
  assert.equal(await page.getByText("Recent re-authentication required", { exact: true }).count(), 0);
  const fillAndVerify = async () => {
    await dialog.getByLabel("Mật khẩu admin", { exact: true }).fill("FakeAdminTestOnly!");
    await dialog.getByLabel("Mã xác thực admin (6 chữ số)", { exact: true }).fill("123456");
    await dialog.getByRole("button", { name: "Xác thực và tiếp tục", exact: true }).click();
  };
  await fillAndVerify();
  await dialog.getByRole("alert").waitFor();
  assert.equal(await dialog.getByLabel("Mật khẩu admin", { exact: true }).inputValue(), "");
  assert.equal(await dialog.getByLabel("Mã xác thực admin (6 chữ số)", { exact: true }).inputValue(), "");
  await mkdir("artifacts/otp-sheet-preview", { recursive: true });
  await page.screenshot({ path: "artifacts/otp-sheet-preview/admin-reauth-dialog.png", fullPage: true });
  await fillAndVerify();
  await dialog.waitFor({ state: "detached" });
  await group.getByRole("button", { name: /^Ẩn 2FA acc/ }).waitFor();
  const countBefore = reveals;
  await group.getByRole("button", { name: /^Ẩn 2FA acc/ }).click();
  mode = "expired";
  await group.getByRole("button", { name: /^Xem 2FA acc/ }).click();
  const expired = page.getByRole("dialog", { name: "Phiên đăng nhập admin đã hết hạn" });
  await expired.waitFor();
  assert.ok(reveals > countBefore); // A cached secret never bypasses the next authorization check.
  assert.equal(await expired.getByLabel("Mật khẩu admin", { exact: true }).count(), 0);
  assert.equal(await expired.getByRole("link", { name: "Đăng nhập lại" }).getAttribute("href"), "/admin-login");
  await page.screenshot({ path: "artifacts/otp-sheet-preview/admin-expired-dialog.png", fullPage: true });
  await expired.getByRole("button", { name: "Đóng", exact: true }).click();
  const logout = page.getByRole("button", { name: "Đăng xuất admin", exact: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Mở menu quản trị", exact: true }).click();
  assert.ok(await logout.isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await logout.click();
  await page.getByRole("alert").filter({ hasText: "Chưa đăng xuất được" }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/admin/otp");
  await page.route("**/admin-login", route => route.fulfill({ contentType: "text/html", body: "<h1>Local login test</h1>" }));
  await logout.click();
  await page.waitForURL(`${state.appUrl}/admin-login`);
  assert.deepEqual(errors, []);
  console.log("PASS: click-to-copy without copy icons; Vietnamese reauth versus expiry dialogs; invalid factors retain dialog and clear inputs; successful reauth retries the secret action; cached secrets still require authorization; logout visible on mobile, sends CSRF, reports failures and redirects only on success.");
} finally { await browser.close(); }
