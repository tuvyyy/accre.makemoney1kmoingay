// Browser verification against the disposable local preview only.
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const state = JSON.parse(
  await readFile(
    path.join(root, ".secrets/otp-portal-preview/connection.json"),
    "utf8",
  ),
);
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
const localDatabase = new URL(state.ownerUrl);
assert.equal(localDatabase.hostname, "127.0.0.1");
assert.equal(localDatabase.pathname, "/accre_otp_preview");
const out = path.join(root, "artifacts/otp-portal-preview");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "msedge" } : {}),
});
try {
  // Keep this UI run independent of cooldowns left by the API test script.
  const sql = postgres(state.ownerUrl, { max: 1 });
  try {
    await sql`create table if not exists private.orders (
      id uuid primary key default gen_random_uuid(),status text not null default 'DA_GIAO_HANG',
      payment_review_required boolean not null default false,
      created_at timestamptz not null default now(),updated_at timestamptz not null default now())`;
    await sql`create table if not exists private.fulfillment_jobs (
      id uuid primary key default gen_random_uuid(),order_id uuid references private.orders(id),status text,
      created_at timestamptz not null default now(),updated_at timestamptz not null default now())`;
    await sql`grant select on private.orders, private.fulfillment_jobs to app_runtime`;
    await sql`truncate private.rate_limits`;
  } finally {
    await sql.end({ timeout: 1 });
  }
  // Restore A's fake shared grant, using only the isolated preview's admin API.
  const response = await fetch(`${state.appUrl}/api/admin/otp/grants`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: state.appUrl },
    body: JSON.stringify({
      action: "ASSIGN",
      customerId: state.customers["a@preview.invalid"],
      email: "shared@preview.invalid",
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    }),
  });
  assert.equal(response.status, 200);
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 1024 },
    locale: "vi-VN",
  });
  const page = await desktop.newPage();
  await page.goto(`${state.appUrl}/otp`, { waitUntil: "networkidle" });
  assert.equal(page.url(), `${state.appUrl}/login`);
  assert.equal(await page.locator('[name="deviceLabel"]').count(), 0);
  assert.equal(await page.locator('input[type="email"]').count(), 0);
  assert.equal(
    await page
      .getByRole("link", { name: "Liên hệ shop qua Zalo" })
      .getAttribute("href"),
    "https://zalo.me/0368878419",
  );
  await page.getByLabel("Số điện thoại Zalo").fill("0900000001");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("OtpLocalTest!2026");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL(`${state.appUrl}/otp`);
  await page.getByRole("button", { name: "Lấy mã", exact: true }).waitFor();
  assert.equal(await page.getByRole("article").count(), 0);
  await page.screenshot({
    path: path.join(out, "customer-desktop.png"),
    fullPage: true,
  });
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("expired@preview.invalid");
  const [denied] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === `${state.appUrl}/api/otp` &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Lấy mã", exact: true }).click(),
  ]);
  assert.equal(denied.status(), 403);
  assert.ok(
    await page
      .getByText(
        "Bạn chưa được cấp quyền, gói đã hết hạn hoặc acc đang tạm dừng. Vui lòng liên hệ shop.",
      )
      .isVisible(),
  );
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("shared@preview.invalid");
  const [allowed] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === `${state.appUrl}/api/otp` &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Lấy mã", exact: true }).click(),
  ]);
  assert.equal(allowed.status(), 200);
  assert.match((await allowed.json()).code, /^\d{6}$/);
  assert.ok(allowed.request().headers()["x-csrf-token"]);
  await page.getByRole("button", { name: "Sao chép", exact: true }).waitFor();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(page.url(), `${state.appUrl}/otp`);
  await page.getByRole("button", { name: "Lấy mã", exact: true }).waitFor();
  console.log(
    "PASS: SĐT + mật khẩu → đúng giao diện OTP cũ; gói hết hạn bị chặn, gói còn hạn lấy được mã với CSRF; tải lại vẫn đăng nhập.",
  );
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "vi-VN",
  });
  const phone = await mobile.newPage();
  await phone.goto(`${state.appUrl}/login`, { waitUntil: "networkidle" });
  assert.ok(
    await phone
      .getByRole("heading", { name: "Đăng nhập", exact: true })
      .isVisible(),
  );
  assert.ok(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await phone.screenshot({
    path: path.join(out, "login-mobile.png"),
    fullPage: true,
  });
  console.log("PASS: Form đăng nhập trên màn hình 390px không tràn ngang.");
  await phone.getByLabel("Số điện thoại Zalo").fill("0900000001");
  await phone.getByLabel("Mật khẩu", { exact: true }).fill("OtpLocalTest!2026");
  await phone.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await phone.waitForURL(`${state.appUrl}/otp`);
  await phone.getByRole("button", { name: "Lấy mã", exact: true }).waitFor();
  assert.ok(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await phone.screenshot({
    path: path.join(out, "customer-mobile.png"),
    fullPage: true,
  });
  await phone.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await phone.waitForURL(`${state.appUrl}/login`);
  await phone.goto(`${state.appUrl}/otp`, { waitUntil: "networkidle" });
  assert.equal(phone.url(), `${state.appUrl}/login`);
  await phone.getByRole("link", { name: "Đăng ký ngay", exact: true }).click();
  await phone.getByRole("heading", { name: "Tạo tài khoản" }).waitFor();
  assert.ok(await phone.getByLabel("Số điện thoại Zalo").isVisible());
  assert.equal(await phone.locator('input[type="email"]').count(), 0);
  await phone.screenshot({
    path: path.join(out, "register-mobile.png"),
    fullPage: true,
  });
  console.log(
    "PASS: Điện thoại đăng nhập vào OTP cũ, đăng xuất về login; form đăng ký dùng SĐT.",
  );
  const signupPhone = `08${String(Math.floor(Math.random() * 100000000)).padStart(8, "0")}`;
  await phone
    .getByLabel("Họ và tên", { exact: true })
    .fill("Khách đăng ký giao diện cũ");
  await phone.getByLabel("Số điện thoại Zalo").fill(signupPhone);
  await phone.getByLabel("Mật khẩu", { exact: true }).fill("OtpLocalTest!2026");
  await phone
    .getByLabel("Xác nhận mật khẩu", { exact: true })
    .fill("OtpLocalTest!2026");
  await phone.getByRole("checkbox").check();
  await phone
    .getByRole("button", { name: "Tạo tài khoản", exact: true })
    .click();
  await phone
    .getByText("Admin cần duyệt tài khoản trước khi bạn có thể đăng nhập.", {
      exact: false,
    })
    .waitFor();
  await phone.getByRole("link", { name: "Về đăng nhập", exact: true }).click();
  await phone.waitForURL(`${state.appUrl}/login`);
  await phone
    .getByRole("heading", { name: "Đăng nhập", exact: true })
    .waitFor();
  await phone.getByLabel("Số điện thoại Zalo").fill(signupPhone);
  await phone.getByLabel("Mật khẩu", { exact: true }).fill("OtpLocalTest!2026");
  await phone.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await phone
    .getByText("Tài khoản đang chờ admin duyệt.", { exact: true })
    .waitFor();
  const data = await (await fetch(`${state.appUrl}/api/admin/users`)).json();
  const customer = data.data.find((c) => c.contact === signupPhone);
  assert.ok(customer?.id);
  const approval = await fetch(`${state.appUrl}/api/admin/users`, {
    method: "PATCH",
    headers: { "content-type": "application/json", origin: state.appUrl },
    body: JSON.stringify({ customerId: customer.id, action: "APPROVE" }),
  });
  assert.equal(approval.status, 200);
  await phone.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await phone.waitForURL(`${state.appUrl}/otp`);
  await phone.getByRole("button", { name: "Lấy mã", exact: true }).waitFor();
  console.log(
    "PASS: Đúng trang /register → chờ duyệt → /login; chưa duyệt bị chặn, duyệt xong đăng nhập mở /otp.",
  );
  const admin = await desktop.newPage();
  await admin.goto(`${state.appUrl}/admin/users`, {
    waitUntil: "networkidle",
  });
  await admin
    .getByRole("heading", { name: "Người dùng", exact: true })
    .waitFor();
  await admin
    .getByPlaceholder("Tìm tên, email hoặc liên hệ")
    .fill("0900000001");
  await admin
    .getByRole("row")
    .filter({ hasText: "0900000001" })
    .getByRole("button", { name: "Gói OTP & nhật ký", exact: true })
    .click();
  await admin
    .getByRole("heading", { name: "Nhật ký khách & thiết bị" })
    .waitFor();
  await admin
    .getByRole("button", { name: "Sao chép thông tin" })
    .first()
    .waitFor();
  await admin.screenshot({ path: path.join(out, "admin-desktop.png") });
  await admin
    .getByRole("heading", { name: "Nhật ký khách & thiết bị" })
    .scrollIntoViewIfNeeded();
  await admin.screenshot({ path: path.join(out, "admin-history.png") });
  console.log(
    "PASS: Đúng /admin/users giữ trang Người dùng, có gói và nhật ký trên từng khách.",
  );
  await admin
    .getByRole("button", { name: "Tạo tài khoản", exact: true })
    .click();
  const manualPhone = `07${String(Math.floor(Math.random() * 100000000)).padStart(8, "0")}`;
  await admin
    .getByLabel("Tên khách", { exact: true })
    .fill("Khách do admin tạo");
  await admin
    .getByLabel("Số điện thoại Zalo", { exact: true })
    .fill(manualPhone);
  await admin
    .getByLabel("Mật khẩu ban đầu", { exact: true })
    .fill("OtpLocalTest!2026");
  const [created] = await Promise.all([
    admin.waitForResponse(
      (r) =>
        r.url() === `${state.appUrl}/api/admin/users` &&
        r.request().method() === "POST",
    ),
    admin
      .getByRole("button", { name: "Tạo tài khoản cho khách", exact: true })
      .click(),
  ]);
  assert.equal(created.status(), 200);
  assert.equal((await created.json()).data.approval_status, "APPROVED");
  await admin
    .locator("#customer-otp-details")
    .getByText(manualPhone, { exact: false })
    .waitFor();
  await admin
    .getByLabel("Email acc cấp cho khách", { exact: true })
    .fill("shared@preview.invalid");
  await admin
    .getByLabel("Ngày giờ hết hạn (UTC+7)", { exact: true })
    .fill(
      new Date(Date.now() + 86400000 + 7 * 3600000).toISOString().slice(0, 16),
    );
  const [assigned] = await Promise.all([
    admin.waitForResponse(
      (r) =>
        r.url() === `${state.appUrl}/api/admin/otp/grants` &&
        r.request().method() === "POST",
    ),
    admin.getByRole("button", { name: "Lưu hạn sử dụng", exact: true }).click(),
  ]);
  assert.equal(assigned.status(), 200);
  await admin
    .locator("#customer-otp-details")
    .getByText("Còn hạn", { exact: true })
    .waitFor();
  const manual = await browser.newContext({
    viewport: { width: 1440, height: 1024 },
    locale: "vi-VN",
  });
  const manualPage = await manual.newPage();
  await manualPage.goto(`${state.appUrl}/login`, { waitUntil: "networkidle" });
  await manualPage.getByLabel("Số điện thoại Zalo").fill(manualPhone);
  await manualPage
    .getByLabel("Mật khẩu", { exact: true })
    .fill("OtpLocalTest!2026");
  await manualPage
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  await manualPage.waitForURL(`${state.appUrl}/otp`);
  await manualPage
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("shared@preview.invalid");
  const [manualOtp] = await Promise.all([
    manualPage.waitForResponse(
      (r) =>
        r.url() === `${state.appUrl}/api/otp` &&
        r.request().method() === "POST",
    ),
    manualPage.getByRole("button", { name: "Lấy mã", exact: true }).click(),
  ]);
  assert.equal(manualOtp.status(), 200);
  await admin.getByRole("button", { name: "Tải lại", exact: true }).click();
  await admin
    .getByRole("button", { name: "Sao chép thông tin", exact: true })
    .first()
    .waitFor();
  await admin.screenshot({
    path: path.join(out, "admin-created-customer.png"),
  });
  const [revoked] = await Promise.all([
    admin.waitForResponse(
      (r) =>
        r.url() === `${state.appUrl}/api/admin/otp/grants` &&
        r.request().method() === "POST",
    ),
    admin.getByRole("button", { name: "Ngừng cấp OTP", exact: true }).click(),
  ]);
  assert.equal(revoked.status(), 200);
  const manualCsrf = (await manual.cookies()).find(
    (c) => c.name === "customer_csrf",
  ).value;
  const blocked = await manual.request.post(`${state.appUrl}/api/otp`, {
    data: { email: "shared@preview.invalid" },
    headers: { origin: state.appUrl, "x-csrf-token": manualCsrf },
  });
  assert.equal(blocked.status(), 403);
  console.log(
    "PASS: /admin/users tạo tài khoản duyệt ngay → cấp gói → khách đăng nhập lấy OTP → hiện nhật ký → ngừng OTP có hiệu lực.",
  );
} finally {
  await browser.close();
}
