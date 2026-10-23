// Tests only a disposable local preview launched with --maintenance.
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const state = JSON.parse(
  await readFile(
    path.join(root, ".secrets/otp-maintenance-preview/connection.json"),
    "utf8",
  ),
);
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
const db = new URL(state.ownerUrl);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/accre_otp_preview");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
assert.ok(state.previewAdmin?.id && state.previewAdmin?.token);
const sql = postgres(state.ownerUrl, { max: 1 });
const out = path.join(root, "artifacts/otp-maintenance-preview");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "msedge" } : {}),
});
try {
  await sql`truncate private.rate_limits`;
  const anon = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "vi-VN",
  });
  const page = await anon.newPage();
  for (const route of [
    "/otp",
    "/login",
    "/register",
    "/otp/login",
    "/otp/register",
    "/otp?preview=1&maintenance=false",
  ]) {
    await page.goto(state.appUrl + route, { waitUntil: "networkidle" });
    await page
      .getByRole("heading", { name: "Hệ thống đang bảo trì" })
      .waitFor();
    assert.equal(await page.locator("input").count(), 0);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await page.screenshot({
    path: path.join(out, "customer-mobile.png"),
    fullPage: true,
  });
  for (const [route, data] of [
    ["/api/otp", { email: "shared@preview.invalid" }],
    ["/api/auth/login", { phone: "0900000001", password: "OtpLocalTest!2026" }],
    [
      "/api/auth/register",
      { name: "Blocked", phone: "0900000099", password: "OtpLocalTest!2026" },
    ],
    ["/api/otp/accounts", undefined],
  ]) {
    const response = await anon.request.fetch(state.appUrl + route, {
      method: data ? "POST" : "GET",
      data,
    });
    assert.equal(response.status(), 503);
    assert.equal(response.headers()["cache-control"], "no-store");
    assert.equal(response.headers()["retry-after"], "60");
    const body = await response.json();
    assert.equal(body.error, "OTP_MAINTENANCE");
    assert.equal(body.code, undefined);
  }
  console.log(
    "PASS: Khách thấy bảo trì tại OTP/login/register; API OTP, đăng nhập, đăng ký và danh sách acc đều bị khóa.",
  );
  const forged = await anon.request.post(
    `${state.appUrl}/api/otp?admin=1&maintenance=false`,
    {
      data: { email: "shared@preview.invalid" },
      headers: { cookie: "admin_session=fake", "x-admin": "true" },
    },
  );
  assert.equal(forged.status(), 503);
  console.log(
    "PASS: Tham số URL, header và cookie admin giả không vượt qua bảo trì.",
  );
  const owner = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "vi-VN",
  });
  await owner.addCookies([
    {
      name: "admin_session",
      value: state.previewAdmin.token,
      url: state.appUrl,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const adminPage = await owner.newPage();
  await adminPage.goto(`${state.appUrl}/login`, {
    waitUntil: "networkidle",
  });
  await adminPage
    .getByRole("heading", { name: "Đăng nhập", exact: true })
    .waitFor();
  await adminPage.getByLabel("Số điện thoại Zalo").fill("0900000001");
  await adminPage
    .getByLabel("Mật khẩu", { exact: true })
    .fill("OtpLocalTest!2026");
  await adminPage
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  await adminPage.waitForURL(`${state.appUrl}/otp`);
  await adminPage
    .getByRole("button", { name: "Lấy mã", exact: true })
    .waitFor();
  await adminPage
    .getByRole("status")
    .filter({ hasText: "Bảo trì đang bật" })
    .waitFor();
  await adminPage.screenshot({
    path: path.join(out, "owner-preview.png"),
    fullPage: true,
  });
  const ownerCookies = await owner.cookies();
  const csrf = ownerCookies.find((c) => c.name === "customer_csrf").value;
  const headers = { origin: state.appUrl, "x-csrf-token": csrf };
  const noGrant = await owner.request.post(`${state.appUrl}/api/otp`, {
    data: { email: "only-b@preview.invalid" },
    headers,
  });
  assert.equal(noGrant.status(), 403);
  const code = await owner.request.post(`${state.appUrl}/api/otp`, {
    data: { email: "shared@preview.invalid" },
    headers,
  });
  assert.equal(code.status(), 200);
  assert.match((await code.json()).code, /^\d{6}$/);
  console.log(
    "PASS: Phiên OWNER có MFA vào kiểm tra được; vẫn phải đăng nhập khách và có đúng gói mới lấy OTP.",
  );
  const customer = await browser.newContext({
    storageState: {
      cookies: ownerCookies.filter((c) => c.name !== "admin_session"),
      origins: [],
    },
  });
  const signedCustomer = await customer.request.post(
    `${state.appUrl}/api/otp`,
    { data: { email: "shared@preview.invalid" }, headers },
  );
  assert.equal(signedCustomer.status(), 503);
  const customerPage = await customer.newPage();
  await customerPage.goto(`${state.appUrl}/otp`);
  await customerPage
    .getByRole("heading", { name: "Hệ thống đang bảo trì" })
    .waitFor();
  console.log("PASS: Cookie khách còn hạn cũng bị chặn trong lúc bảo trì.");
  await sql`update private.admin_sessions set mfa_verified_at=null where admin_user_id=${state.previewAdmin.id}`;
  assert.equal(
    (await owner.request.get(`${state.appUrl}/api/otp/accounts`)).status(),
    503,
  );
  await sql`update private.admin_sessions set mfa_verified_at=now() where admin_user_id=${state.previewAdmin.id}`;
  await sql`update private.admin_users set role='VIEWER' where id=${state.previewAdmin.id}`;
  assert.equal(
    (await owner.request.get(`${state.appUrl}/api/otp/accounts`)).status(),
    503,
  );
  await sql`update private.admin_users set role='OWNER' where id=${state.previewAdmin.id}`;
  await sql`update private.admin_sessions set revoked_at=now() where admin_user_id=${state.previewAdmin.id}`;
  assert.equal(
    (await owner.request.get(`${state.appUrl}/api/otp/accounts`)).status(),
    503,
  );
  console.log(
    "PASS: Admin chưa MFA, không có quyền hoặc phiên bị thu hồi đều không vào được.",
  );
} finally {
  await sql`update private.admin_users set role='OWNER' where id=${state.previewAdmin.id}`;
  await sql`update private.admin_sessions set revoked_at=null,mfa_verified_at=now() where admin_user_id=${state.previewAdmin.id}`;
  await sql.end({ timeout: 1 });
  await browser.close();
}
