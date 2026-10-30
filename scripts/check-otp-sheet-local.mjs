import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import postgres from "postgres";
import { chromium } from "playwright";

const state = JSON.parse(await readFile(".secrets/otp-portal-preview/connection.json", "utf8"));
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).hostname, "127.0.0.1");
assert.equal(new URL(state.ownerUrl).pathname, "/accre_otp_preview");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
const base = state.appUrl, endpoint = `${base}/api/admin/otp/sheet`;
async function post(body, expected = 200) {
  const response = await fetch(endpoint, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json();
  assert.equal(response.status, expected, result.message || body.action);
  return result;
}
const date = value => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const day = 86400000, stamp = Date.now();
const initialResponse = await fetch(endpoint);
assert.equal(initialResponse.status, 200);
assert.equal(initialResponse.headers.get("cache-control"), "no-store");
const initial = (await initialResponse.json()).data;
const customerA = initial.customers.find(c => c.phone === "0900000001");
const customerB = initial.customers.find(c => c.phone === "0900000002");
const pending = initial.customers.find(c => c.phone === "0900000003");
const account = await post({ action: "SAVE_ACCOUNT", email: `sheet-api-${stamp}@preview.invalid`, accountType: "ACC SHARE", recordedOn: date(stamp), purchasedOn: date(stamp - 3 * day), password: "LocalSheetOnly!2026", totp: "JBSWY3DPEHPK3PXP" });
assert.ok(account.data.accounts.find(a => a.id === account.id).password_configured);
assert.equal(JSON.stringify(account.data).includes("LocalSheetOnly!2026"), false);
assert.equal(JSON.stringify(account.data).includes("JBSWY3DPEHPK3PXP"), false);
assert.equal((await post({ action: "REVEAL", id: account.id, field: "password" })).value, "LocalSheetOnly!2026");
assert.equal((await post({ action: "REVEAL", id: account.id, field: "totp" })).value, "JBSWY3DPEHPK3PXP");
const grantBody = { action: "SAVE_GRANT", accountId: account.id, customerId: customerA.id, startsOn: date(stamp - 2 * day), endsOn: date(stamp + 25 * day) };
const grant = await post(grantBody);
await post({ ...grantBody, customerId: pending.id }, 400);
await post({ ...grantBody, startsOn: date(stamp + 40 * day) }, 400);
await post(grantBody, 400);
const crossOrigin = await fetch(endpoint, { method: "POST", headers: { origin: "https://unrelated.invalid", "content-type": "application/json" }, body: JSON.stringify(grantBody) });
assert.equal(crossOrigin.status, 403);
const sql = postgres(state.ownerUrl, { max: 1, onnotice: () => {} });
try {
  await sql`update private.otp_access_grants set assigned_at=expires_at-interval '30 days' where account_id=${state.accounts["expired@preview.invalid"]} and assigned_at>=expires_at`;
  await sql`update otp.accounts set max_users=1 where id=${account.id}`;
  await post({ ...grantBody, customerId: customerB.id }, 400);
  await sql`update otp.accounts set max_users=6 where id=${account.id}`;
  const [stored] = await sql`select password_ciphertext from private.otp_sheet_accounts where account_id=${account.id}`;
  assert.ok(stored.password_ciphertext && stored.password_ciphertext.toString("utf8") !== "LocalSheetOnly!2026");
} finally { await sql.end({ timeout: 1 }); }

await mkdir("artifacts/otp-sheet-preview", { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
try {
  const context = await browser.newContext({ viewport: { width: 2400, height: 1150 }, locale: "vi-VN" });
  // Verify that dates saved in the grid are exactly the dates served to the customer.
  const csrf = await (await context.request.get(`${base}/api/auth/csrf`)).json();
  const login = await context.request.post(`${base}/api/auth/login`, { headers: { origin: base, "x-csrf-token": csrf.token }, data: { phone: "0900000001", password: "OtpLocalTest!2026" } });
  assert.equal(login.status(), 200);
  let own = await (await context.request.get(`${base}/api/otp/accounts`)).json();
  assert.equal(date(own.grants.find(g => g.id === grant.id).assigned_at), grantBody.startsOn);
  assert.equal(date(own.grants.find(g => g.id === grant.id).expires_at), grantBody.endsOn);
  await post({ ...grantBody, id: grant.id, startsOn: date(stamp + 3 * day), endsOn: date(stamp + 30 * day) });
  const cookie = (await context.cookies()).find(c => c.name === "customer_csrf").value;
  const futureOtp = await context.request.post(`${base}/api/otp`, { headers: { origin: base, "x-csrf-token": cookie }, data: { email: `sheet-api-${stamp}@preview.invalid` } });
  assert.equal(futureOtp.status(), 403);
  assert.equal((await futureOtp.json()).error, "GRANT_NOT_STARTED");
  await post({ ...grantBody, id: grant.id });

  const page = await context.newPage();
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(30000);
  await page.goto(`${base}/admin/otp`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("heading", { name: "Tài khoản & khách sử dụng", exact: true }).waitFor();
  const sharedGrant = own.grants.find(g => g.account_id === state.accounts["shared@preview.invalid"]);
  const sharedDays = Math.max(0, Math.ceil((Date.parse(sharedGrant.expires_at) - Date.now()) / day));
  await page.locator(`tbody[data-account-id="${sharedGrant.account_id}"]`).getByText(`${sharedDays} ngày`, { exact: true }).first().waitFor();
  assert.equal(await page.getByRole("columnheader", { name: "Acc Usage", exact: true }).count(), 0);
  assert.equal(await page.getByRole("columnheader", { name: "Sống/Đi", exact: true }).count(), 0);
  for (const name of ["Date", "Date mua", "Loại", "Lưu"]) assert.equal(await page.getByRole("columnheader", { name, exact: true }).count(), 0);
  await page.getByRole("button", { name: "Thêm hàng acc", exact: true }).first().click();
  const fresh = page.locator('tbody[data-account-id^="new-"]').last();
  const email = `sheet-ui-${stamp}@preview.invalid`;
  await fresh.locator('input[type="email"]').fill(email);
  await fresh.getByLabel(/^Pass acc/).fill("LocalUiOnly!2026");
  await fresh.getByLabel(/^2FA acc/).fill("JBSWY3DPEHPK3PXP");
  const [createdResponse] = await Promise.all([
    page.waitForResponse(r => r.url() === endpoint && r.request().postDataJSON()?.action === "SAVE_ACCOUNT"),
    fresh.getByRole("button", { name: "Lưu acc", exact: true }).click(),
  ]);
  assert.equal(createdResponse.status(), 200);
  const created = await createdResponse.json();
  const group = page.locator(`tbody[data-account-id="${created.id}"]`);
  for (const customer of [customerA, customerB]) {
    await group.getByRole("button", { name: "Thêm dòng khách", exact: true }).click();
    const row = group.locator('tr[data-grant-id^="new-"]').last();
    await row.locator("select").selectOption(customer.id);
    await row.getByLabel(/^Ngày bắt đầu dòng/).fill(date(stamp - 2 * day));
    await row.getByLabel(/^Ngày hết hạn dòng/).fill(date(stamp + (customer.id === customerA.id ? 2 : 25) * day));
    const [saved] = await Promise.all([
      page.waitForResponse(r => r.url() === endpoint && r.request().postDataJSON()?.action === "SAVE_GRANT"),
      row.getByRole("button", { name: "Lưu", exact: true }).click(),
    ]);
    assert.equal(saved.status(), 200);
    const savedData = await saved.json();
    const storedGrant = savedData.data.grants.find(g => g.account_id === created.id && g.customer_id === customer.id);
    assert.equal(date(storedGrant.assigned_at), date(stamp - 2 * day));
    assert.equal(date(storedGrant.expires_at), date(stamp + (customer.id === customerA.id ? 2 : 25) * day));
    await row.waitFor({ state: "detached" });
  }
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await group.locator("tr[data-grant-id]").count(), 2);
  assert.equal(await group.getByRole("button", { name: /^Sao chép Pass acc/ }).count(), 1);
  assert.equal(await group.locator('input[type="password"]').count(), 0);
  await page.screenshot({ path: "artifacts/otp-sheet-preview/sheet-desktop.png", fullPage: true });
  await page.getByLabel("Tìm trong bảng 2FA").fill(email);
  assert.equal(await page.locator("tbody[data-account-id]").count(), 1);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const table = page.getByLabel("Bảng quản lý 2FA, cuộn ngang để xem các cột");
  await table.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  await page.screenshot({ path: "artifacts/otp-sheet-preview/sheet-customer-rows.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log("PASS: local sheet CRUD, encrypted credentials and reveal, separate customer rows, date persistence and customer sync, future-start blocking, capacity, duplicate/invalid/pending rejection, same-origin checks, search, desktop/mobile layout.");
} finally { await browser.close(); }
