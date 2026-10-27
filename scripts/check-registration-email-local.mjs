// Real HTTP + Postgres + SMTP, restricted to the disposable local fixture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { latestRegistrationCode } from "./lib/registration-email-fixture.mjs";
const state = JSON.parse(await readFile(new URL("../.secrets/otp-portal-preview/connection.json", import.meta.url), "utf8"));
assert.equal(state.emailDelivery ?? "local", "local", "Automated email tests require the fake SMTP preview, without --gmail.");
const db = new URL(state.ownerUrl);
assert.equal(db.hostname, "127.0.0.1"); assert.equal(db.pathname, "/accre_otp_preview");
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1"); assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
const sql = postgres(state.ownerUrl, { max: 1, onnotice: () => {} });
const digest = value => createHash("sha256").update(value).digest("hex");
const password = "OtpLocalTest!2026";
class Client {
  jar = new Map();
  async post(route, body, csrf = true) {
    if (csrf && !this.jar.has("preauth_csrf")) {
      const response = await fetch(state.appUrl + "/api/auth/csrf");
      for (const cookie of response.headers.getSetCookie()) this.cookie(cookie);
    }
    const response = await fetch(state.appUrl + route, {
      method: "POST", headers: { origin: state.appUrl, "content-type": "application/json",
        cookie: [...this.jar].map(([k,v]) => `${k}=${v}`).join("; "),
        ...(csrf ? { "x-csrf-token": this.jar.get("preauth_csrf") } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
    });
    for (const cookie of response.headers.getSetCookie()) this.cookie(cookie);
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => ({})) };
  }
  cookie(raw) { const pair = raw.split(";")[0]; const at = pair.indexOf("="); this.jar.set(pair.slice(0, at), pair.slice(at+1)); }
}
const send = (client, phone, email) => client.post("/api/auth/register/email-code", { phone, email });
const finish = (client, phone, email, code) => client.post("/api/auth/register", { phone, email, password, code, approval: "APPROVED" });
const reset = () => sql`truncate private.rate_limits`;
let counter = 0;
function fixture() { const phone = `06${String(Date.now()).slice(-6)}${String(counter++).padStart(2,"0")}`; return { phone, email: `email-${phone}@preview.invalid` }; }
const pass = message => console.log(`PASS: ${message}`);
try {
  await reset();
  const c = new Client(); const f = fixture();
  assert.equal((await c.post("/api/auth/register/availability", f, false)).status, 403);
  assert.equal((await c.post("/api/auth/register/availability", { email: "bad-email" })).status, 400);
  assert.deepEqual((await c.post("/api/auth/register/availability", f)).body, { ok: true, available: { phone: true, email: true } });
  assert.deepEqual((await c.post("/api/auth/register/availability", { phone: f.phone })).body, { ok: true, available: { phone: true, email: null } });
  assert.deepEqual((await c.post("/api/auth/register/availability", { email: f.email })).body, { ok: true, available: { phone: null, email: true } });
  assert.equal((await c.post("/api/auth/register/email-code", f, false)).status, 403);
  assert.equal((await send(c, f.phone, "bad-email")).status, 400);
  assert.equal((await finish(c, f.phone, f.email, "123456")).status, 400);
  assert.equal((await sql`select count(*)::int as n from private.customers where phone=${f.phone}`)[0].n, 0);
  pass("Không bỏ qua xác thực, không gửi mã khi thiếu CSRF hoặc email sai");
  const sent = await send(c, f.phone, f.email);
  assert.equal(sent.status, 200); assert.equal(sent.body.code, undefined); assert.equal(sent.body.expiresIn, 600);
  assert.match(sent.headers.getSetCookie().join(";"), /HttpOnly/i);
  assert.match(sent.headers.getSetCookie().join(";"), /SameSite=lax/i);
  const token = c.jar.get("registration_email");
  const code = await latestRegistrationCode(f.email);
  const [row] = await sql`select * from private.registration_email_challenges where token_hash=${digest(token)}`;
  assert.equal(row.code_hash, digest(`${token}:${code}`)); assert.notEqual(row.code_hash, code); assert.ok(row.sent_at);
  assert.equal((await send(c, f.phone, f.email)).status, 429);
  pass("SMTP gửi mã vào hộp thư local; response không chứa mã; cookie HttpOnly, hạn 10 phút, chống gửi liên tục");
  await reset();
  const wrong = code === "000000" ? "000001" : "000000";
  assert.equal((await finish(c, f.phone, f.email, wrong)).status, 400);
  assert.equal((await sql`select attempts from private.registration_email_challenges where token_hash=${digest(token)}`)[0].attempts, 1);
  assert.equal((await finish(new Client(), f.phone, f.email, code)).status, 400);
  assert.equal((await finish(c, "0900000099", f.email, code)).status, 400);
  assert.equal((await finish(c, f.phone, "other@preview.invalid", code)).status, 400);
  pass("Sai mã được ghi nhận; mã gắn đúng trình duyệt, SĐT và email");
  await reset();
  await sql`update private.registration_email_challenges set expires_at=now()-interval '1 second' where token_hash=${digest(token)}`;
  assert.equal((await finish(c, f.phone, f.email, code)).status, 400);
  const oldClient = new Client(); oldClient.jar = new Map(c.jar);
  const resent = await send(c, f.phone, f.email); assert.equal(resent.status, 200);
  const newCode = await latestRegistrationCode(f.email);
  assert.notEqual(c.jar.get("registration_email"), token);
  assert.ok((await sql`select consumed_at from private.registration_email_challenges where token_hash=${digest(token)}`)[0].consumed_at);
  assert.equal((await finish(oldClient, f.phone, f.email, code)).status, 400);
  await reset();
  const results = await Promise.all([finish(c, f.phone, f.email, newCode), finish(c, f.phone, f.email, newCode)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
  const [customer] = await sql`select * from private.customers where phone=${f.phone}`;
  assert.equal(customer.email, f.email); assert.ok(customer.email_verified_at); assert.equal(customer.approval_status, "PENDING");
  assert.notEqual(customer.password_hash, password);
  assert.equal((await sql`select count(*)::int as n from private.customer_sessions where customer_id=${customer.id}`)[0].n, 0);
  pass("Hết hạn bị chặn, gửi lại vô hiệu mã cũ, mã dùng một lần kể cả hai yêu cầu đồng thời; chỉ tạo khách PENDING sau xác thực");
  const inboxCount = async () => JSON.parse(await readFile(new URL("../.secrets/otp-portal-preview/emails.json", import.meta.url), "utf8")).messages.length;
  const messagesBeforeDuplicate = await inboxCount();
  const challengesBeforeDuplicate = (await sql`select count(*)::int as n from private.registration_email_challenges`)[0].n;
  assert.deepEqual((await c.post("/api/auth/register/availability", { phone: "+84" + f.phone.slice(1), email: "unused@preview.invalid" })).body,
    { ok: true, available: { phone: false, email: true } });
  assert.deepEqual((await c.post("/api/auth/register/availability", { email: f.email.toUpperCase() })).body,
    { ok: true, available: { phone: null, email: false } });
  for (const duplicate of [{ phone: f.phone, email: "unused@preview.invalid" }, { phone: fixture().phone, email: f.email }]) {
    await reset();
    const response = await send(new Client(), duplicate.phone, duplicate.email);
    assert.equal(response.status, 400);
    assert.match(response.body.message, /đã được đăng ký/);
  }
  assert.equal(await inboxCount(), messagesBeforeDuplicate);
  assert.equal((await sql`select count(*)::int as n from private.registration_email_challenges`)[0].n, challengesBeforeDuplicate);
  pass("Kiểm tra ngay từng ô SĐT/email, chuẩn hóa +84 và hoa/thường; không gửi email hay tạo challenge; API nhận mã vẫn chặn trùng");
  await reset();
  const locked = new Client(); const l = fixture();
  assert.equal((await send(locked, l.phone, l.email)).status, 200);
  const correct = await latestRegistrationCode(l.email);
  for (let i=0; i<5; i++) {
    await reset();
    assert.equal((await finish(locked, l.phone, l.email, correct === "999999" ? "999998" : "999999")).status, 400);
  }
  await reset(); assert.equal((await finish(locked, l.phone, l.email, correct)).status, 400);
  assert.equal((await sql`select attempts from private.registration_email_challenges where token_hash=${digest(locked.jar.get("registration_email"))}`)[0].attempts, 5);
  pass("Sai 5 lần khóa mã, nhập đúng sau đó cũng không được đăng ký");
  await reset();
  const failClient = new Client(); const fail = fixture();
  const delivery = await send(failClient, fail.phone, "fail@preview.invalid");
  assert.equal(delivery.status, 503); assert.equal(failClient.jar.has("registration_email"), false);
  assert.equal((await sql`select count(*)::int as n from private.registration_email_challenges where phone=${fail.phone}`)[0].n, 0);
  pass("Gửi email lỗi không cấp cookie, không để lại mã hợp lệ hoặc tạo khách");
  console.log("Hoàn tất kiểm tra đăng ký qua email. Chỉ sử dụng SMTP và database giả trên localhost.");
} finally { await sql.end({ timeout: 1 }); }
