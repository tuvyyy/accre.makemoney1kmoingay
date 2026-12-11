import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { password as passwordPrompt } from "@inquirer/prompts";
import { hash, verify } from "@node-rs/argon2";

const ARGON_OPTIONS = { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1, outputLen: 32 };

export function strongAdminPassword(value) {
  return typeof value === "string" && value.length >= 16 && value.length <= 128
    && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
}

export function adminPasswordResetSql(email, passwordHash) {
  const target = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) throw new Error("Admin email is invalid");
  if (!/^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/.test(passwordHash))
    throw new Error("An Argon2id password hash is required");
  const literal = value => "'" + value.replaceAll("'", "''") + "'";
  return `-- Password reset for ${target.replaceAll("--", "")}.
-- Keeps the existing role, MFA enrollment, and encryption keys.
-- Revokes this admin's existing sessions; no other account is changed.
-- Exactly one active admin with a complete MFA enrollment must match.
-- This single statement is atomic. No result row means nothing was reset.
with target as (
  select id from private.admin_users
  where lower(email) = ${literal(target)}
    and is_active = true and mfa_enabled = true
    and totp_secret_ciphertext is not null and totp_secret_iv is not null
    and totp_secret_auth_tag is not null and totp_key_version is not null
    and (select count(*) from private.admin_users where lower(email) = ${literal(target)}) = 1
  for update
), changed as (
  update private.admin_users a
  set password_hash = ${literal(passwordHash)}, password_changed_at = now(),
      session_version = a.session_version + 1, updated_at = now()
  from target t where a.id = t.id
  returning a.id, a.email, a.role, a.mfa_enabled, a.session_version
), revoked as (
  update private.admin_sessions s set revoked_at = now()
  from changed a where s.admin_user_id = a.id and s.revoked_at is null
  returning s.id
), logged as (
  insert into private.audit_logs(event_type, actor_type, outcome, metadata)
  select 'ADMIN_PASSWORD_RESET', 'SYSTEM', 'SUCCESS',
    jsonb_build_object('admin_user_id', a.id::text, 'mfa_preserved', true,
      'sessions_revoked', (select count(*) from revoked))
  from changed a returning id
)
select a.email, a.role, a.mfa_enabled, a.session_version,
  (select count(*) from revoked) as sessions_revoked
from changed a where exists(select 1 from logged);
`;
}

async function main() {
  const email = process.argv.find(value => value.startsWith("--email="))?.slice(8) || "admin@accrehen.local";
  console.log(`Chuẩn bị đặt lại mật khẩu cho ${email}. Giữ nguyên MFA và quyền admin.`);
  console.log("Công cụ chỉ tạo file SQL trên máy, không kết nối hay thay đổi database.");
  let password;
  while (true) {
    password = await passwordPrompt({ message: "Mật khẩu mới (16–128 ký tự, có chữ hoa/thường, số và ký tự đặc biệt):", mask: "*" });
    if (!strongAdminPassword(password)) { console.log("Mật khẩu chưa đạt yêu cầu. Vui lòng nhập lại."); continue; }
    const confirmation = await passwordPrompt({ message: "Nhập lại mật khẩu mới:", mask: "*" });
    if (password !== confirmation) { console.log("Hai mật khẩu chưa khớp. Vui lòng nhập lại."); continue; }
    break;
  }
  const passwordHash = await hash(password, ARGON_OPTIONS);
  if (!(await verify(passwordHash, password, ARGON_OPTIONS))) throw new Error("Password hash verification failed");
  const sql = adminPasswordResetSql(email, passwordHash);
  const directory = path.resolve(".secrets");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const output = path.join(directory, `admin-password-reset-${Date.now()}.sql`);
  await writeFile(output, sql, { encoding: "utf8", mode: 0o600, flag: "wx" });
  console.log(`Đã tạo: ${output}`);
  console.log("Chưa áp dụng lên database. Chạy file SQL trong Supabase SQL Editor của đúng project khi sẵn sàng.");
  console.log("Sau khi áp dụng, đăng nhập bằng mật khẩu mới và mã Authenticator hiện tại.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("Chưa tạo được file đặt lại mật khẩu. Database không bị thay đổi."); process.exitCode = 1; });
}
