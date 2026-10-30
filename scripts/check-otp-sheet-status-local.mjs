import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import postgres from "postgres";
import { chromium } from "playwright";

const state = JSON.parse(await readFile(".secrets/otp-portal-preview/connection.json", "utf8"));
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).pathname, "/accre_otp_preview");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
const sql = postgres(state.ownerUrl, { max: 1, onnotice: () => {} });
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const endpoint = `${state.appUrl}/api/admin/otp/sheet`;
try {
  const email = `status-check-${Date.now()}@preview.invalid`;
  const [account] = await sql`insert into otp.accounts(email,normalized_email,status) values(${email},${email},'ACTIVE') returning id`;
  const payload = await (await fetch(endpoint)).json();
  assert.equal(payload.data.accounts.find(a => a.id === account.id).status, "ACTIVE");
  const disabled = payload.data.accounts.find(a => a.email === "disabled@preview.invalid");
  assert.equal(disabled.status, "DISABLED");

  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  await page.goto(`${state.appUrl}/admin/otp`, { waitUntil: "networkidle", timeout: 120000 });
  const filter = page.getByLabel("Lọc trạng thái tài khoản");
  const group = id => page.locator(`tbody[data-account-id="${id}"]`);
  assert.equal(await filter.inputValue(), "ACTIVE");
  assert.equal(await group(disabled.id).count(), 0);
  await group(account.id).getByText("Đang hoạt động", { exact: true }).waitFor();

  await filter.selectOption("DISABLED");
  await group(disabled.id).getByText("Tạm dừng", { exact: true }).waitFor();
  assert.equal(await group(disabled.id).getByRole("button", { name: "Thêm dòng khách" }).isDisabled(), true);
  await filter.selectOption("ALL");
  assert.equal(await group(account.id).count(), 1);
  assert.equal(await group(disabled.id).count(), 1);

  // A change made elsewhere must replace the old status when the sheet regains focus.
  await filter.selectOption("ACTIVE");
  await sql`update otp.accounts set status='DISABLED' where id=${account.id}`;
  const refresh = page.waitForResponse(r => r.url() === endpoint && r.request().method() === "GET");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refresh;
  await group(account.id).waitFor({ state: "detached" });
  await filter.selectOption("DISABLED");
  await group(account.id).getByText("Tạm dừng", { exact: true }).waitFor();
  assert.equal(await group(account.id).getByRole("button", { name: "Thêm dòng khách" }).isDisabled(), true);

  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" });
  const denied = await fetch(endpoint, { method: "POST", headers: { origin: state.appUrl, "content-type": "application/json" }, body: JSON.stringify({ action: "SAVE_GRANT", accountId: account.id, customerId: state.customers["a@preview.invalid"], startsOn: date.format(new Date()), endsOn: date.format(new Date(Date.now() + 86400000)) }) });
  assert.equal(denied.status, 400);
  assert.match((await denied.json()).message, /tạm dừng/);

  await sql`update otp.accounts set status='DEAD' where id=${account.id}`;
  await page.getByRole("button", { name: "Tải lại", exact: true }).click();
  await group(account.id).waitFor({ state: "detached" });
  await filter.selectOption("DEAD");
  await group(account.id).getByText("Die / Lỗi", { exact: true }).waitFor();
  await page.getByLabel("Tìm trong bảng 2FA").fill(email);
  assert.equal(await page.locator("tbody[data-account-id]").count(), 1);

  // Background refresh must not discard or hide a row with unsaved edits.
  await filter.selectOption("ALL");
  await group(account.id).getByRole("button", { name: /^Sửa tài khoản acc/ }).click();
  await group(account.id).getByLabel(/^Email acc/).fill(`draft-${email}`);
  await page.evaluate(() => { window.__sheetBackgroundReads = 0; const original = window.fetch; window.fetch = (...args) => { if (args[0] === "/api/admin/otp/sheet") window.__sheetBackgroundReads++; return original(...args); }; });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  assert.equal(await page.evaluate(() => window.__sheetBackgroundReads), 0);
  assert.equal(await group(account.id).getByLabel(/^Email acc/).inputValue(), `draft-${email}`);
  await group(account.id).getByRole("button", { name: /^Hủy sửa acc/ }).click();
  await mkdir("artifacts/otp-sheet-preview", { recursive: true });
  await page.screenshot({ path: "artifacts/otp-sheet-preview/account-status-filter.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log("PASS: API includes stored account status; default hides paused/dead accounts; status filters, labels and disabled controls work; focus refresh reflects changes; server rejects paused assignments; drafts survive background refresh.");
} finally {
  await browser.close();
  await sql.end({ timeout: 1 });
}
