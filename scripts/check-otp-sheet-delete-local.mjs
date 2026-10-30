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
  const result = await response.json(); assert.equal(response.status, expected, result.message || body.action); return result;
}
const date = value => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const stamp = Date.now(), email = `delete-test-${stamp}@preview.invalid`;
const data = (await (await fetch(endpoint)).json()).data;
const a = data.customers.find(c => c.phone === "0900000001"), b = data.customers.find(c => c.phone === "0900000002");
const account = await post({ action: "SAVE_ACCOUNT", email, accountType: "ACC SHARE", recordedOn: date(stamp), purchasedOn: "", totp: "JBSWY3DPEHPK3PXP" });
const grantBody = { action: "SAVE_GRANT", accountId: account.id, startsOn: date(stamp - 86400000), endsOn: date(stamp + 25 * 86400000) };
const first = await post({ ...grantBody, customerId: a.id });
const second = await post({ ...grantBody, customerId: b.id });
await post({ action: "DELETE_GRANT", id: first.id, accountId: state.accounts["shared@preview.invalid"] }, 400);
assert.ok((await (await fetch(endpoint)).json()).data.grants.some(g => g.id === first.id));
const crossOrigin = await fetch(endpoint, { method: "POST", headers: { origin: "https://unrelated.invalid", "content-type": "application/json" }, body: JSON.stringify({ action: "DELETE_GRANT", id: first.id, accountId: account.id }) });
assert.equal(crossOrigin.status, 403);

const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const sql = postgres(state.ownerUrl, { max: 1, onnotice: () => {} });
await mkdir("artifacts/otp-sheet-preview", { recursive: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "vi-VN" });
  const page = await context.newPage(); const errors = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${base}/admin/otp`, { waitUntil: "networkidle", timeout: 120000 });
  await page.getByLabel("Tìm trong bảng 2FA").fill(email);
  const group = page.locator(`tbody[data-account-id="${account.id}"]`);
  const row = group.locator(`tr[data-grant-id="${first.id}"]`);
  const remove = row.getByRole("button", { name: `Xóa khách khỏi acc, dòng ${first.id}`, exact: true });
  const dialog = page.getByRole("dialog", { name: "Xóa khách khỏi acc?", exact: true });
  await remove.click(); await dialog.waitFor();
  assert.ok((await dialog.textContent()).includes(a.name)); assert.ok((await dialog.textContent()).includes(email));
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await dialog.waitFor({ state: "hidden" }); assert.equal(await row.count(), 1);
  await remove.click(); await dialog.waitFor();
  await page.screenshot({ path: "artifacts/otp-sheet-preview/delete-customer-confirm.png", fullPage: true });
  const [deleted] = await Promise.all([
    page.waitForResponse(r => r.url() === endpoint && r.request().postDataJSON()?.action === "DELETE_GRANT"),
    dialog.getByRole("button", { name: "Xóa khỏi acc", exact: true }).click(),
  ]);
  assert.equal(deleted.status(), 200); await row.waitFor({ state: "detached" });
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await group.locator(`tr[data-grant-id="${second.id}"]`).count(), 1);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator(`tr[data-grant-id="${first.id}"]`).count(), 0);
  const [stored] = await sql`select status,revoked_at from private.otp_access_grants where id=${first.id}`;
  assert.equal(stored.status, "REVOKED"); assert.ok(stored.revoked_at);
  const [customer] = await sql`select is_active from private.customers where id=${a.id}`;
  assert.equal(customer.is_active, true);
  const [audit] = await sql`select count(*)::int as count from private.audit_logs where event_type='OTP_SHEET_GRANT_DELETE' and metadata->>'grantId'=${first.id}`;
  assert.equal(audit.count, 1);

  async function customerClient(phone) {
    const client = await browser.newContext();
    const csrf = await (await client.request.get(`${base}/api/auth/csrf`)).json();
    assert.equal((await client.request.post(`${base}/api/auth/login`, { headers: { origin: base, "x-csrf-token": csrf.token }, data: { phone, password: "OtpLocalTest!2026" } })).status(), 200);
    return client;
  }
  const clientA = await customerClient("0900000001"), clientB = await customerClient("0900000002");
  const ownA = await (await clientA.request.get(`${base}/api/otp/accounts`)).json();
  assert.equal(ownA.grants.some(g => g.account_id === account.id), false);
  async function otp(client) {
    const token = (await client.cookies()).find(c => c.name === "customer_csrf").value;
    return client.request.post(`${base}/api/otp`, { headers: { origin: base, "x-csrf-token": token }, data: { email } });
  }
  const denied = await otp(clientA); assert.equal(denied.status(), 403); assert.equal((await denied.json()).error, "GRANT_REVOKED");
  const allowed = await otp(clientB); assert.equal(allowed.status(), 200); assert.match((await allowed.json()).code, /^\d{6}$/);
  await post({ ...grantBody, customerId: a.id, id: first.id }, 400); // Stale edits cannot undo deletion.
  await post({ action: "DELETE_GRANT", id: first.id, accountId: account.id }); // Repeat is harmless.
  assert.equal((await sql`select count(*)::int as count from private.audit_logs where event_type='OTP_SHEET_GRANT_DELETE' and metadata->>'grantId'=${first.id}`)[0].count, 1);

  await page.getByLabel("Tìm trong bảng 2FA").fill(email);
  await group.getByRole("button", { name: "Thêm dòng khách", exact: true }).click();
  const draft = group.locator('tr[data-grant-id^="new-"]');
  await draft.locator("select").selectOption(a.id);
  const [restored] = await Promise.all([
    page.waitForResponse(r => r.url() === endpoint && r.request().postDataJSON()?.action === "SAVE_GRANT"),
    draft.getByRole("button", { name: "Lưu", exact: true }).click(),
  ]);
  assert.equal(restored.status(), 200); assert.equal((await restored.json()).id, first.id);
  await draft.waitFor({ state: "detached" });
  assert.ok((await (await clientA.request.get(`${base}/api/otp/accounts`)).json()).grants.some(g => g.account_id === account.id));
  await post({ action: "DELETE_GRANT", id: first.id, accountId: account.id });
  // Changing the selected customer can also reuse a previously removed relationship.
  const moved = await post({ ...grantBody, id: second.id, customerId: a.id }); assert.equal(moved.id, first.id);
  const movedBack = await post({ ...grantBody, id: first.id, customerId: b.id }); assert.equal(movedBack.id, second.id);
  assert.deepEqual(errors, []);
  console.log("PASS: remove confirmation/cancel, correct account binding, persisted revocation and audit, customer retained, removed customer loses OTP immediately, other customer unaffected, stale edits blocked, safe repeat, re-add and customer reassignment work.");
} finally { await sql.end({ timeout: 1 }); await browser.close(); }
