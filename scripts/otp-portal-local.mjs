// Isolated preview: no production DB, no .env secrets, no shop workers/webhooks.
import { randomBytes, createCipheriv, createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { hash } from "@node-rs/argon2";
import { startLocalSmtp } from "./lib/local-smtp.mjs";
import { parseEnv } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const maintenance = process.argv.includes("--maintenance");
const storefrontMaintenance = maintenance || process.argv.includes("--storefront-maintenance");
const gmail = process.argv.includes("--gmail");
let gmailSettings = null;
let approvalRequired = true; // Automated fixtures retain the manual-approval checks.
if (gmail) {
  const configured = parseEnv(await readFile(path.join(root, ".env.local"), "utf8"));
  if (configured.SMTP_HOST !== "smtp.gmail.com" || !configured.SMTP_USER?.endsWith("@gmail.com")
    || !configured.SMTP_PASS || !configured.AUTH_EMAIL_FROM || !["465", "587"].includes(configured.SMTP_PORT || "465")) {
    throw new Error("Chưa có cấu hình Gmail. Chạy node scripts/configure-registration-gmail.mjs trước.");
  }
  gmailSettings = Object.fromEntries(["AUTH_EMAIL_FROM", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"].map(key => [key, configured[key] || ""]));
  approvalRequired = configured.CUSTOMER_APPROVAL_REQUIRED !== "false";
}
const stateDir = path.join(
  root,
  ".secrets",
  maintenance ? "otp-maintenance-preview" : "otp-portal-preview",
);
const port = Number(
  process.argv.find((value) => value.startsWith("--port="))?.slice(7) ||
    (maintenance ? 3018 : 3017),
);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid local port");
const container = `accre-otp-preview-${randomBytes(4).toString("hex")}`;
const ownerPassword = randomBytes(24).toString("hex");
const runtimePassword = randomBytes(24).toString("hex");
const otpKey = randomBytes(32);
let started = false;
let child;
let owner;
let cleaning = false;
let mail;
function docker(args, options = {}) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    windowsHide: true,
    ...options,
  });
  if (result.status !== 0 && args[0] === "info")
    throw new Error("Docker chưa sẵn sàng. Mở Docker Desktop, chờ engine chạy rồi chạy lại npm run otp:local. Không cần .env.local cho bản thử này.");
  if (result.status !== 0)
    throw new Error(`Docker operation failed: ${args[0]}`);
  return result.stdout.trim();
}
async function cleanup() {
  if (cleaning) return;
  cleaning = true;
  if (child && !child.killed) child.kill();
  if (owner) await owner.end({ timeout: 1 }).catch(() => {});
  if (mail) await mail.close();
  if (started) docker(["rm", "-f", container]); // Only the container created by this process.
}
process.on("SIGINT", () => {
  void cleanup().finally(() => process.exit(0));
});
process.on("SIGTERM", () => {
  void cleanup().finally(() => process.exit(0));
});

try {
  docker(["info", "--format", "{{.ServerVersion}}"]);
  docker(
    [
      "run",
      "--detach",
      "--name",
      container,
      "--label",
      "accre.otp-preview=true",
      "--publish",
      "127.0.0.1::5432",
      "--tmpfs",
      "/var/lib/postgresql/data",
      "--env",
      "POSTGRES_PASSWORD",
      "--env",
      "POSTGRES_DB=accre_otp_preview",
      "postgres:17-alpine",
    ],
    { env: { ...process.env, POSTGRES_PASSWORD: ownerPassword } },
  );
  started = true;
  const binding = docker(["port", container, "5432/tcp"]);
  if (!/^127\.0\.0\.1:\d+$/.test(binding))
    throw new Error("Unexpected local database binding");
  const ownerUrl = `postgres://postgres:${ownerPassword}@${binding}/accre_otp_preview`;
  const runtimeUrl = `postgres://otp_runtime:${runtimePassword}@${binding}/accre_otp_preview`;
  owner = postgres(ownerUrl, {
    max: 1,
    connect_timeout: 2,
    onnotice: () => {},
  });
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      await owner`select 1`;
      ready = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (!ready) throw new Error("Local database did not start");
  await owner.unsafe(
    await readFile(
      path.join(root, "scripts/fixtures/otp-portal-local.sql"),
      "utf8",
    ),
  );
  await owner.unsafe(
    await readFile(
      path.join(root, "supabase/migrations/072_otp_customer_portal.sql"),
      "utf8",
    ),
  );
  await owner.unsafe(await readFile(path.join(root, "supabase/migrations/073_registration_email_verification.sql"), "utf8"));
  await owner.unsafe(await readFile(path.join(root, "supabase/migrations/076_password_reset_challenges.sql"), "utf8"));
  await owner.unsafe(await readFile(path.join(root, "supabase/migrations/077_customer_email_verification.sql"), "utf8"));
  await owner.unsafe(await readFile(path.join(root, "scripts/fixtures/otp-sheet-local.sql"), "utf8"));
  await owner.unsafe(await readFile(path.join(root, "supabase/migrations/074_otp_management_sheet.sql"), "utf8"));
  await owner.unsafe(await readFile(path.join(root, "scripts/fixtures/storefront-local.sql"), "utf8"));
  // SQL literal contains only locally generated hex, never application secrets.
  await owner.unsafe(
    `create role otp_runtime login inherit password '${runtimePassword}'; grant app_runtime to otp_runtime`,
  );
  const password = "OtpLocalTest!2026";
  const passwordHash = await hash(password, {
    algorithm: 2,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
    outputLen: 32,
  });
  const customers = {};
  let previewAdmin;
  if (maintenance) {
    const token = randomBytes(32).toString("base64url");
    const csrf = randomBytes(32).toString("base64url");
    const digest = (value) => createHash("sha256").update(value).digest("hex");
    const [admin] = await owner`insert into private.admin_users(email,role)
      values('owner@preview.invalid','OWNER') returning id`;
    await owner`insert into private.admin_sessions(admin_user_id,token_hash,csrf_token_hash,mfa_verified_at,expires_at,absolute_expires_at,session_version)
      values(${admin.id},${digest(token)},${digest(csrf)},now(),now()+interval '2 hours',now()+interval '12 hours',1)`;
    previewAdmin = { token, csrf, id: admin.id };
  }
  for (const [name, email, phone, status] of [
    ["Khách A", "a@preview.invalid", "0900000001", "APPROVED"],
    ["Khách B", "b@preview.invalid", "0900000002", "APPROVED"],
    ["Chờ duyệt", "pending@preview.invalid", "0900000003", "PENDING"],
  ]) {
    const [row] =
      await owner`insert into private.customers(name,contact,email,phone,password_hash,password_changed_at,approval_status)
      values(${name},${phone},${email},${phone},${passwordHash},now(),${status}) returning id`;
    customers[email] = row.id;
  }
  const accounts = {};
  for (const email of [
    "shared@preview.invalid",
    "expired@preview.invalid",
    "only-b@preview.invalid",
    "disabled@preview.invalid",
  ]) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", otpKey, iv);
    const ciphertext = Buffer.concat([
      cipher.update("JBSWY3DPEHPK3PXP", "utf8"),
      cipher.final(),
    ]);
    const [row] =
      await owner`insert into otp.accounts(email,normalized_email,label,status,totp_secret_ciphertext,totp_secret_iv,totp_secret_auth_tag)
      values(${email},${email},'Acc giả để test',${email.startsWith("disabled") ? "DISABLED" : "ACTIVE"},${ciphertext},${iv},${cipher.getAuthTag()}) returning id`;
    accounts[email] = row.id;
  }
  for (const [customer, email, days] of [
    ["a", "shared", 30],
    ["b", "shared", 30],
    ["a", "expired", -1],
    ["b", "only-b", 30],
    ["a", "disabled", 30],
  ]) {
    await owner`insert into private.otp_access_grants(customer_id,account_id,assigned_at,expires_at)
      values(${customers[`${customer}@preview.invalid`]},${accounts[`${email}@preview.invalid`]},now()-interval '2 days',now()+${days}*interval '1 day')`;
  }
  const appUrl = `http://127.0.0.1:${port}`;
  await mkdir(stateDir, { recursive: true });
  if (!gmail) mail = await startLocalSmtp(path.join(stateDir, "emails.json"));
  await writeFile(
    path.join(stateDir, "connection.json"),
    JSON.stringify({
      appUrl,
      ownerUrl,
      runtimeUrl,
      container,
      customers,
      accounts,
      previewAdmin,
      emailDelivery: gmail ? "gmail" : "local",
      approvalRequired,
      storefrontMaintenance,
    }),
    { mode: 0o600 },
  );
  const localEnv = {};
  for (const name of [
    "PATH",
    "Path",
    "SystemRoot",
    "SYSTEMROOT",
    "ComSpec",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMFILES",
    "ProgramFiles",
    "ProgramFiles(x86)",
  ]) {
    if (process.env[name]) localEnv[name] = process.env[name];
  }
  // Next loads project dotenv files itself. Empty every declared key BEFORE it
  // runs so production values in those files cannot be imported into the preview.
  for (const name of [
    ".env",
    ".env.local",
    ".env.development",
    ".env.development.local",
  ]) {
    const content = await readFile(path.join(root, name), "utf8").catch(
      () => "",
    );
    for (const match of content.matchAll(
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z_0-9]*)\s*=/gm,
    ))
      localEnv[match[1]] = "";
  }
  Object.assign(localEnv, {
    NODE_ENV: "development",
    DATABASE_URL: runtimeUrl,
    DATABASE_POOL_SIZE: "3",
    NEXT_PUBLIC_APP_URL: appUrl,
    NEXT_DIST_DIR: maintenance
      ? ".next-otp-shop-maintenance-preview"
      : ".next-otp-shop-preview",
    DEV_BYPASS_ADMIN_AUTH: maintenance ? "false" : "true",
    OTP_LOCAL_PREVIEW: "true",
    OTP_CUSTOMER_PORTAL_ENABLED: "true",
    STOREFRONT_MAINTENANCE_MODE: String(storefrontMaintenance),
    OTP_MAINTENANCE_MODE: String(maintenance),
    OTP_ENCRYPTION_KEY_V1: otpKey.toString("base64"),
    DELIVERY_ENCRYPTION_KEY_V1: randomBytes(32).toString("base64"),
    PROVIDER_FULFILLMENT_ENABLED: "false",
    TELEGRAM_PRODUCT_PROMOTIONS_ENABLED: "false",
    NEXT_TELEMETRY_DISABLED: "1",
    AUTH_EMAIL_FROM: "acc re <shop@preview.invalid>",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(mail?.port || "465"),
    CUSTOMER_APPROVAL_REQUIRED: String(approvalRequired),
  });
  if (gmailSettings) Object.assign(localEnv, gmailSettings);
  console.log(`BẢN THỬ RIÊNG · ${appUrl}/otp · Admin: ${appUrl}/admin/users`);
  console.log(`Trang chủ: ${appUrl}/ · Bảo trì cửa hàng: ${storefrontMaintenance ? "bật" : "tắt"}`);
  console.log(
    `SĐT giả để thử: 0900000001 (A) / 0900000002 (B) / 0900000003 (chờ duyệt) · Mật khẩu: ${password}`,
  );
  console.log(
    gmail
      ? "Database chỉ trên máy, dữ liệu giả. Chỉ nạp cấu hình Gmail, không nạp khóa dịch vụ khác, không chạy worker. Ctrl+C để dừng bản thử."
      : "Database chỉ trên máy, dữ liệu giả. Không nạp khóa thật, không chạy worker. Ctrl+C để dừng và xóa container thử.",
  );
  if (gmail) console.log("GỬI EMAIL THẬT BẰNG GMAIL: khách bấm nhận mã sẽ nhận thư thật. Database và acc vẫn là dữ liệu thử riêng.");
  child = spawn(
    process.execPath,
    [
      path.join(root, "node_modules/next/dist/bin/next"),
      "dev",
      "--webpack",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    { cwd: root, env: localEnv, stdio: "inherit", windowsHide: true },
  );
  await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Could not start local preview",
  );
  process.exitCode = 1;
} finally {
  await cleanup();
}
