import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { latestRegistrationCode } from "./lib/registration-email-fixture.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stateDir = path.join(root, ".secrets/otp-portal-preview");
const state = JSON.parse(
  await readFile(path.join(stateDir, "connection.json"), "utf8"),
);
assert.equal(state.emailDelivery ?? "local", "local", "Automated registration tests require the fake SMTP preview, without --gmail.");
for (const address of [state.ownerUrl, state.runtimeUrl]) {
  const url = new URL(address);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/accre_otp_preview");
}
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
const sql = postgres(state.ownerUrl, { max: 1, onnotice: () => {} });
const checks = [];
const password = "OtpLocalTest!2026";
class Client {
  jar = new Map();
  constructor(
    agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
  ) {
    this.agent = agent;
  }
  async request(route, body, options = {}) {
    const method = options.method ?? (body === undefined ? "GET" : "POST");
    const headers = { "user-agent": this.agent, ...options.headers };
    if (this.jar.size)
      headers.cookie = [...this.jar]
        .map(([key, value]) => `${key}=${value}`)
        .join("; ");
    if (body !== undefined) headers["content-type"] = "application/json";
    if (method !== "GET") headers.origin = state.appUrl;
    const response = await fetch(state.appUrl + route, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
    const cookies = response.headers.getSetCookie();
    for (const cookie of cookies) {
      const pair = cookie.split(";")[0];
      const at = pair.indexOf("=");
      this.jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const text = await response.text();
    const data =
      text && response.headers.get("content-type")?.includes("application/json")
        ? JSON.parse(text)
        : {};
    return { status: response.status, data, cookies };
  }
  async preauth() {
    return (await this.request("/api/auth/csrf")).data.token;
  }
  async login(phone, extra = {}) {
    return this.request(
      "/api/auth/login",
      {
        phone,
        password,
        rememberMe: true,
        ...extra,
      },
      { headers: { "x-csrf-token": await this.preauth() } },
    );
  }
  async otp(email, csrf = true) {
    return this.request(
      "/api/otp",
      { email },
      {
        headers: csrf
          ? { "x-csrf-token": this.jar.get("customer_csrf") ?? "" }
          : {},
      },
    );
  }
}
function passed(label) {
  checks.push(label);
  console.log(`PASS: ${label}`);
}
try {
  // Reset only fixtures in this explicitly validated disposable local database.
  for (const [email, phone] of [
    ["a@preview.invalid", "0900000001"],
    ["b@preview.invalid", "0900000002"],
    ["pending@preview.invalid", "0900000003"],
  ]) {
    await sql`update private.customers set phone=${phone},contact=${phone} where id=${state.customers[email]}`;
  }
  await sql`truncate private.rate_limits`;
  await sql`update private.otp_access_grants set status='ACTIVE',revoked_at=null,
    expires_at=case when account_id=${state.accounts["expired@preview.invalid"]} then now()-interval '1 day' else now()+interval '30 days' end
    where customer_id in (${state.customers["a@preview.invalid"]},${state.customers["b@preview.invalid"]})`;
  const anon = new Client();
  assert.equal((await anon.otp("shared@preview.invalid")).status, 401);
  passed("Chưa đăng nhập không lấy được OTP qua API");
  const pending = new Client();
  assert.equal((await pending.login("0900000003")).status, 403);
  assert.ok(!pending.jar.get("customer_session"));
  passed("Chưa được duyệt không được cấp phiên đăng nhập");
  const a = new Client();
  const b = new Client(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0",
  );
  assert.equal((await a.login("a@preview.invalid")).status, 401);
  assert.equal(
    (await a.login("0900000001", { password: "wrong-password" })).status,
    401,
  );
  const signedA = await a.login("0900000001");
  assert.equal(signedA.status, 200);
  assert.equal((await b.login("+84900000002")).status, 200);
  assert.ok(
    signedA.cookies.some(
      (cookie) =>
        cookie.startsWith("customer_session=") &&
        /Max-Age=2592000/i.test(cookie) &&
        /HttpOnly/i.test(cookie),
    ),
  );
  passed(
    "Đăng nhập bằng SĐT, chuẩn hóa +84; chặn email/sai mật khẩu; cookie ghi nhớ 30 ngày và HttpOnly",
  );
  const initial = (
    await sql`select s.id,d.device_id from private.customer_sessions s join private.otp_session_details d on d.session_id=s.id
    where s.customer_id=${state.customers["a@preview.invalid"]} order by s.created_at desc limit 1`
  )[0];
  assert.equal((await a.otp("shared@preview.invalid", false)).status, 403);
  passed("Phiên hợp lệ vẫn phải có CSRF khi lấy OTP");
  assert.equal((await a.otp("only-b@preview.invalid")).status, 403);
  assert.equal((await a.otp("expired@preview.invalid")).status, 403);
  assert.equal((await a.otp("disabled@preview.invalid")).status, 403);
  passed("Chặn acc của khách khác, gói hết hạn và acc bị tạm dừng");
  await sql`truncate private.rate_limits`;
  const allowed = await a.otp("shared@preview.invalid");
  assert.equal(allowed.status, 200);
  assert.ok(/^\d{6}$/.test(allowed.data.code));
  assert.equal((await a.otp("shared@preview.invalid")).status, 429);
  passed("Gói còn hạn nhận mã, yêu cầu liên tiếp bị giới hạn");
  await sql`update private.otp_access_grants set expires_at=now()-interval '1 second'
    where customer_id=${state.customers["a@preview.invalid"]} and account_id=${state.accounts["shared@preview.invalid"]}`;
  const expired = await a.otp("shared@preview.invalid");
  assert.equal(expired.status, 403);
  assert.equal(expired.data.code, undefined);
  passed("Gói vừa hết hạn bị chặn ngay dù cookie đăng nhập còn nguyên");
  await sql`truncate private.rate_limits`;
  assert.equal((await b.otp("shared@preview.invalid")).status, 200);
  passed("Khách B trên cùng acc vẫn lấy OTP khi gói A hết hạn");
  const admin = new Client();
  const renewal = await admin.request("/api/admin/otp/grants", {
    action: "ASSIGN",
    customerId: state.customers["a@preview.invalid"],
    email: "shared@preview.invalid",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  });
  assert.equal(renewal.status, 200);
  await sql`truncate private.rate_limits`;
  assert.equal((await a.otp("shared@preview.invalid")).status, 200);
  passed("Gia hạn mở lại quyền lấy OTP của đúng khách");
  await sql`truncate private.rate_limits`;
  let releaseLock;
  let reportLockReady;
  const lockReady = new Promise((resolve) => {
    reportLockReady = resolve;
  });
  const unlock = new Promise((resolve) => {
    releaseLock = resolve;
  });
  const locking = sql.begin(async (tx) => {
    await tx`update private.otp_access_grants set expires_at=now()+interval '100 milliseconds'
      where customer_id=${state.customers["a@preview.invalid"]} and account_id=${state.accounts["shared@preview.invalid"]}`;
    await tx`lock table private.rate_limits in access exclusive mode`;
    reportLockReady();
    await unlock;
  });
  await lockReady;
  const inFlight = a.otp("shared@preview.invalid");
  try {
    await new Promise((resolve) => setTimeout(resolve, 800));
  } finally {
    releaseLock();
  }
  await locking;
  const raced = await inFlight;
  assert.equal(raced.status, 403);
  assert.equal(raced.data.code, undefined);
  passed("Kiểm tra lại quyền trước khi trả mã nếu gói đổi hạn trong lúc xử lý");
  assert.equal(
    (
      await admin.request("/api/admin/otp/grants", {
        action: "ASSIGN",
        customerId: state.customers["a@preview.invalid"],
        email: "shared@preview.invalid",
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      })
    ).status,
    200,
  );
  const activity = await admin.request(
    `/api/admin/otp/customers?customerId=${state.customers["a@preview.invalid"]}`,
  );
  assert.equal(activity.status, 200);
  assert.deepEqual(activity.data.customers.map(customer => customer.id), [state.customers["a@preview.invalid"]]);
  assert.ok(
    activity.data.events.some(
      (event) =>
        event.event_type === "WEB_LOGIN" &&
        event.browser === "Chrome" &&
        event.os === "Windows",
    ),
  );
  assert.ok(
    activity.data.events.some(
      (event) =>
        event.event_type === "OTP_REQUEST" &&
        event.outcome === "SUCCESS" &&
        event.account_email === "shared@preview.invalid",
    ),
  );
  assert.ok(
    activity.data.events.some(
      (event) =>
        event.event_type === "OTP_REQUEST" && event.outcome === "DENIED",
    ),
  );
  assert.ok(
    activity.data.events.some(
      (event) =>
        event.event_type === "OTP_REQUEST" &&
        event.outcome === "DENIED" &&
        event.account_email === "expired@preview.invalid",
    ),
  );
  for (const event of activity.data.events) {
    assert.equal(event.customer_id, state.customers["a@preview.invalid"]);
    assert.ok(
      event.web_login_at &&
        event.occurred_at &&
        event.device_id &&
        event.session_id,
    );
  }
  assert.ok(
    !activity.data.events.some((event) => Object.hasOwn(event, "code")),
  );
  assert.ok(!JSON.stringify(activity.data).includes("JBSWY3DPEHPK3PXP"));
  passed(
    "Admin lọc nhật ký đúng khách, có thiết bị/thời gian/acc/kết quả; không chứa OTP hay secret",
  );
  const logout = await a.request(
    "/api/auth/logout",
    {},
    { headers: { "x-csrf-token": a.jar.get("customer_csrf") } },
  );
  assert.equal(logout.status, 200);
  assert.equal((await a.otp("shared@preview.invalid")).status, 401);
  assert.equal((await a.login("0900000001")).status, 200);
  const again = (
    await sql`select s.id,d.device_id from private.customer_sessions s join private.otp_session_details d on d.session_id=s.id
    where s.customer_id=${state.customers["a@preview.invalid"]} order by s.created_at desc limit 1`
  )[0];
  assert.equal(again.device_id, initial.device_id);
  assert.notEqual(again.id, initial.id);
  const [old] =
    await sql`select revoked_at from private.customer_sessions where id=${initial.id}`;
  assert.ok(old.revoked_at);
  passed(
    "Đăng nhập lại giữ mã thiết bị, có mã phiên mới và giữ lịch sử phiên cũ",
  );
  const phone = `09${String(Math.floor(Math.random() * 100000000)).padStart(8, "0")}`;
  const created = await admin.request("/api/admin/users", {
    phone: `+84${phone.slice(1)}`,
    password,
  });
  assert.equal(created.status, 200);
  assert.equal(created.data.data.phone, phone);
  assert.equal(created.data.data.name, phone);
  assert.equal(created.data.data.approval_status, "APPROVED");
  assert.equal((await new Client().login(phone)).status, 200);
  passed("Admin tạo bằng SĐT +84, khách đăng nhập bằng SĐT 0 tương ứng");
  const registered = new Client();
  const registrationPhone = `08${String(Math.floor(Math.random() * 100000000)).padStart(8, "0")}`;
  const registrationEmail = `register-${registrationPhone}@preview.invalid`;
  const codeSent = await registered.request("/api/auth/register/email-code",
    { phone: registrationPhone, email: registrationEmail },
    { headers: { "x-csrf-token": await registered.preauth() } });
  assert.equal(codeSent.status, 200);
  const registrationCode = await latestRegistrationCode(registrationEmail);
  const registration = await registered.request(
    "/api/auth/register",
    {
      phone: registrationPhone,
      email: registrationEmail,
      code: registrationCode,
      password,
      approval: "APPROVED",
    },
    { headers: { "x-csrf-token": await registered.preauth() } },
  );
  assert.equal(registration.status, 200);
  assert.equal(registration.data.pendingApproval, true);
  assert.equal((await registered.login(registrationPhone)).status, 403);
  const duplicate = await registered.request(
    "/api/auth/register",
    {
      phone: `+84${registrationPhone.slice(1)}`,
      email: registrationEmail,
      code: registrationCode,
      password,
    },
    { headers: { "x-csrf-token": await registered.preauth() } },
  );
  assert.equal(duplicate.status, 400);
  const [newCustomer] =
    await sql`select id from private.customers where phone=${registrationPhone}`;
  assert.equal(
    (
      await admin.request(
        "/api/admin/users",
        { customerId: newCustomer.id, action: "APPROVE" },
        { method: "PATCH" },
      )
    ).status,
    200,
  );
  assert.equal((await registered.login(registrationPhone)).status, 200);
  passed(
    "Tự đăng ký SĐT → chờ duyệt → admin duyệt → đăng nhập; chặn trùng SĐT và tự cấp APPROVED",
  );
  const [grant] =
    await sql`select id from private.otp_access_grants where customer_id=${state.customers["a@preview.invalid"]} and account_id=${state.accounts["shared@preview.invalid"]}`;
  assert.equal(
    (
      await admin.request("/api/admin/otp/grants", {
        action: "REVOKE",
        grantId: grant.id,
      })
    ).status,
    200,
  );
  assert.equal((await a.otp("shared@preview.invalid")).status, 403);
  passed("Ngừng cấp OTP có hiệu lực với phiên khách đang mở");
  const [event] = await sql`select id from private.otp_access_events limit 1`;
  await assert.rejects(
    () =>
      sql`update private.otp_access_events set reason='changed' where id=${event.id}`,
  );
  passed("Nhật ký chống sửa/xóa qua trigger append-only");
  const summary = {
    checkedAt: new Date().toISOString(),
    environment: "LOCAL_DISPOSABLE_POSTGRES",
    checks,
    realChatGptTouched: false,
  };
  await writeFile(
    path.join(stateDir, "check-result.json"),
    JSON.stringify(summary, null, 2),
  );
  console.log(
    `Hoàn tất ${checks.length} nhóm kiểm tra. Không truy cập ChatGPT thật hoặc database khách.`,
  );
} finally {
  await sql.end({ timeout: 1 });
}
