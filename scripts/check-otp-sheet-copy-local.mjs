import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const state = JSON.parse(await readFile(".secrets/otp-portal-preview/connection.json", "utf8"));
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).pathname, "/accre_otp_preview");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
const base = state.appUrl, endpoint = `${base}/api/admin/otp/sheet`, stamp = Date.now();
const email = `copy-test-${stamp}@preview.invalid`, password = " Copy local!2026 ", totp = "JBSWY3DPEHPK3PXP";
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
await mkdir("artifacts/otp-sheet-preview", { recursive: true });
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: "vi-VN" });
  // Inspect the clipboard boundary without changing the user's system clipboard.
  await context.addInitScript(() => {
    window.__otpTestClipboard = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { window.__otpTestClipboard = text; } } });
  });
  const page = await context.newPage(); const errors = []; page.on("pageerror", err => errors.push(err.message));
  await page.goto(`${base}/admin/otp`, { waitUntil: "networkidle", timeout: 120000 });
  assert.equal(await page.evaluate(() => window.isSecureContext), true);
  assert.deepEqual(await page.locator("thead th").allTextContents(), ["TT", "Tài Khoản", "Khách", "Ngày bắt đầu", "Ngày hết hạn", "Đã dùng", "Còn lại"]);
  await page.getByRole("button", { name: "Thêm hàng acc", exact: true }).first().click();
  const fresh = page.locator('tbody[data-account-id^="new-"]').last();
  await fresh.getByLabel(/^Email acc/).fill(email);
  await fresh.getByLabel(/^Pass acc/).fill(password);
  await fresh.getByLabel(/^2FA acc/).fill(totp);
  const [created] = await Promise.all([
    page.waitForResponse(r => r.url() === endpoint && r.request().postDataJSON()?.action === "SAVE_ACCOUNT"),
    fresh.getByRole("button", { name: "Lưu acc", exact: true }).click(),
  ]);
  assert.equal(created.status(), 200); const id = (await created.json()).id;
  const group = page.locator(`tbody[data-account-id="${id}"]`);
  await group.getByRole("button", { name: /^Sao chép Email acc/ }).waitFor();
  assert.equal(await group.locator("tr").first().locator("td").count(), 3); // TT, combined account, empty customer area.
  const expectCopied = async (button, value) => {
    await button.click();
    await page.waitForFunction(expected => window.__otpTestClipboard === expected, value);
  };
  await expectCopied(group.getByRole("button", { name: /^Sao chép Email acc/ }), email);
  await expectCopied(group.getByRole("button", { name: /^Sao chép Pass acc/ }), password);
  await expectCopied(group.getByRole("button", { name: /^Sao chép 2FA acc/ }), totp);
  assert.equal((await group.textContent()).includes(password), false);
  assert.equal((await group.textContent()).includes(totp), false);
  await group.getByRole("button", { name: /^Xem Pass acc/ }).click();
  await group.getByRole("button", { name: /^Ẩn Pass acc/ }).waitFor();
  assert.ok((await group.textContent()).includes(password));
  await group.getByRole("button", { name: /^Ẩn Pass acc/ }).click();
  await group.getByRole("button", { name: /^Sửa tài khoản acc/ }).click();
  assert.equal(await group.getByLabel(/^Email acc/).inputValue(), email);
  const updatedEmail = `copy-updated-${stamp}@preview.invalid`, updatedPassword = " New copy local!2026 ";
  await group.getByLabel(/^Email acc/).fill(updatedEmail);
  await group.getByLabel(/^Pass acc/).fill(updatedPassword);
  const [saved] = await Promise.all([
    page.waitForResponse(r => r.url() === endpoint && r.request().postDataJSON()?.action === "SAVE_ACCOUNT"),
    group.getByRole("button", { name: "Lưu acc", exact: true }).click(),
  ]);
  assert.equal(saved.status(), 200);
  await group.getByRole("button", { name: /^Sao chép Email acc/ }).waitFor();
  await expectCopied(group.getByRole("button", { name: /^Sao chép Email acc/ }), updatedEmail);
  await expectCopied(group.getByRole("button", { name: /^Sao chép Pass acc/ }), updatedPassword);
  await page.reload({ waitUntil: "networkidle" });
  await expectCopied(group.getByRole("button", { name: /^Sao chép Pass acc/ }), updatedPassword);
  assert.equal((await group.textContent()).includes(updatedPassword), false);
  assert.equal(await group.locator('input[type="password"]').count(), 0);
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error("test clipboard denied"); }; });
  await group.getByRole("button", { name: /^Sao chép Email acc/ }).click();
  await page.getByRole("alert").filter({ hasText: "Chưa sao chép được" }).waitFor();
  await page.evaluate(() => { navigator.clipboard.writeText = async text => { window.__otpTestClipboard = text; }; });
  await expectCopied(group.getByRole("button", { name: /^Sao chép Email acc/ }), updatedEmail);
  await page.getByLabel("Tìm trong bảng 2FA").fill(updatedEmail);
  await page.screenshot({ path: "artifacts/otp-sheet-preview/combined-account-copy.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const scroller = page.getByLabel("Bảng quản lý 2FA, cuộn ngang để xem các cột");
  await scroller.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  assert.ok(await group.getByText("Chưa gắn khách.", { exact: false }).isVisible());
  assert.deepEqual(errors, []);
  console.log("PASS: seven columns, combined Email/Pass/2FA cell, correct individual clipboard values, secrets remain masked, editing and saving preserved, updated credential cache, persistence, clipboard failure feedback, mobile scrolling.");
} finally { await browser.close(); }
