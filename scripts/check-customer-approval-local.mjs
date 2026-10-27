// No email is sent. Seed single-use challenges only in the disposable fixture
// database and exercise registration/login using its real runtime role.
// Run: node --conditions=react-server --import=tsx scripts/check-customer-approval-local.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes, randomInt, createHash } from "node:crypto";
import postgres from "postgres";
const state = JSON.parse(await readFile(new URL("../.secrets/otp-portal-preview/connection.json", import.meta.url), "utf8"));
for (const address of [state.ownerUrl, state.runtimeUrl]) {
  const url = new URL(address);
  assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.pathname, "/accre_otp_preview");
}
assert.equal(new URL(state.appUrl).hostname, "127.0.0.1");
assert.match(state.container, /^accre-otp-preview-[0-9a-f]{8}$/);
process.env.DATABASE_URL = state.runtimeUrl;
process.env.DATABASE_POOL_SIZE = "1";
process.env.NEXT_PUBLIC_APP_URL = state.appUrl;
process.env.OTP_CUSTOMER_PORTAL_ENABLED = "true";
const registrationModule = await import("../lib/auth/registration-email.ts");
const { registerEmailVerifiedCustomer } = registrationModule.default ?? registrationModule;
const portalModule = await import("../lib/otp/portal-service.ts");
const { authenticatePortalCustomer, createPhoneCustomer } = portalModule.default ?? portalModule;
const dbModule = await import("../lib/database.ts");
const { database } = dbModule.default ?? dbModule;
const owner = postgres(state.ownerUrl, { max: 1, onnotice: () => {} });
const password = "OtpLocalTest!2026";
const digest = value => createHash("sha256").update(value).digest("hex");
let counter = 0;
function fixture() {
  const phone = `05${String(Date.now()).slice(-6)}${String(counter++).padStart(2,"0")}`;
  return { phone, email: `approval-${phone}@preview.invalid`, password };
}
async function challenge(details) {
  const token = randomBytes(32).toString("base64url");
  const code = String(randomInt(1_000_000)).padStart(6,"0");
  await owner`insert into private.registration_email_challenges(token_hash,phone,email,code_hash,expires_at,sent_at)
    values(${digest(token)},${details.phone},${details.email},${digest(`${token}:${code}`)},now()+interval '10 minutes',now())`;
  return { ...details, token, code };
}
const pass = value => console.log(`PASS: ${value}`);
try {
  process.env.CUSTOMER_APPROVAL_REQUIRED = "true";
  const pendingInput = await challenge(fixture());
  const pending = await registerEmailVerifiedCustomer(pendingInput);
  assert.equal(pending.approval_status,"PENDING");
  assert.equal((await authenticatePortalCustomer(pending.phone,password)).approval_status,"PENDING");
  process.env.CUSTOMER_APPROVAL_REQUIRED = "false";
  assert.equal(await authenticatePortalCustomer(pending.phone,"wrong-password"),null);
  assert.equal((await owner`select approval_status from private.customers where id=${pending.id}`)[0].approval_status,"PENDING");
  assert.equal((await authenticatePortalCustomer(pending.phone,password)).approval_status,"APPROVED");
  assert.ok((await owner`select approved_at from private.customers where id=${pending.id}`)[0].approved_at);
  pass("Bật duyệt giữ PENDING; tắt duyệt kích hoạt khách đã xác thực khi đăng nhập đúng mật khẩu");
  const automatic = await registerEmailVerifiedCustomer(await challenge(fixture()));
  assert.equal(automatic.approval_status,"APPROVED");
  assert.ok((await owner`select approved_at from private.customers where id=${automatic.id}`)[0].approved_at);
  process.env.CUSTOMER_APPROVAL_REQUIRED = "true";
  assert.equal((await authenticatePortalCustomer(automatic.phone,password)).approval_status,"APPROVED");
  pass("Khách mới được kích hoạt ngay sau xác thực; bật lại duyệt không khóa khách đã được kích hoạt");
  const unverifiedInput = fixture();
  const unverified = await createPhoneCustomer(unverifiedInput.phone,password,"PENDING");
  process.env.CUSTOMER_APPROVAL_REQUIRED = "false";
  assert.equal((await authenticatePortalCustomer(unverified.phone,password)).approval_status,"PENDING");
  await owner`update private.customers set approval_status='REJECTED' where id=${pending.id}`;
  assert.equal((await authenticatePortalCustomer(pending.phone,password)).approval_status,"REJECTED");
  await owner`update private.customers set approval_status='PENDING',is_active=false where id=${pending.id}`;
  assert.equal((await authenticatePortalCustomer(pending.phone,password)).is_active,false);
  assert.equal((await owner`select approval_status from private.customers where id=${pending.id}`)[0].approval_status,"PENDING");
  pass("Không bỏ qua email, không tự mở lại tài khoản bị từ chối hoặc bị khóa");
  const csrfResponse = await fetch(state.appUrl+"/api/auth/csrf");
  const csrf = (await csrfResponse.json()).token;
  const jar = new Map([["preauth_csrf",csrf]]);
  const request = async (route,body) => {
    const response = await fetch(state.appUrl+route,{method:"POST",headers:{origin:state.appUrl,"content-type":"application/json",
      cookie:[...jar].map(([k,v])=>`${k}=${v}`).join("; "),"x-csrf-token":route==="/api/otp"?jar.get("customer_csrf"):csrf},body:JSON.stringify(body)});
    for(const raw of response.headers.getSetCookie()) {const pair=raw.split(";")[0];const at=pair.indexOf("=");jar.set(pair.slice(0,at),pair.slice(at+1));}
    return {status:response.status,body:await response.json().catch(()=>({}))};
  };
  const webInput = await challenge(fixture());
  jar.set("registration_email",webInput.token);
  const signup = await request("/api/auth/register",webInput);
  assert.equal(signup.status,200); assert.equal(signup.body.pendingApproval,false);
  assert.equal((await request("/api/auth/login",{phone:webInput.phone,password})).status,200);
  const otp = await request("/api/otp",{email:"shared@preview.invalid"});
  assert.equal(otp.status,403); assert.equal(otp.body.code,undefined);
  assert.match(otp.body.message,/chưa được cấp quyền|hết hạn/);
  pass("API đăng ký trả đăng nhập ngay; khách vào được web nhưng chưa có gói vẫn không lấy được OTP");
  console.log("Hoàn tất. Không gửi email, không truy cập database production.");
} finally { await owner.end({timeout:1}); await database().end({timeout:1}); }
