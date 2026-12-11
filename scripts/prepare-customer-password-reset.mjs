import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { password as passwordPrompt } from "@inquirer/prompts";
import { hash, verify } from "@node-rs/argon2";

const ARGON_OPTIONS = { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1, outputLen: 32 };

export function customerPasswordResetSql(phone, passwordHash) {
  // Require the canonical login identifier; never interpolate unchecked input.
  if (typeof phone !== "string" || !/^0\d{9,10}$/.test(phone))
    throw new Error("Use the phone number as 10–11 digits beginning with 0");
  if (typeof passwordHash !== "string" || !/^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/.test(passwordHash))
    throw new Error("An application-compatible Argon2id password hash is required");
  return `-- Reset only the existing approved, active customer with phone ${phone}.
-- Preserve approval, OTP grants, OTP secrets and all other customers.
-- One atomic statement. No result row means no account was changed.
with target as (
  select id from private.customers
  where phone = '${phone}' and is_active = true and approval_status = 'APPROVED'
    and password_hash is not null
    and (select count(*) from private.customers where phone = '${phone}') = 1
  for update
), changed as (
  update private.customers c
  set password_hash = '${passwordHash}', password_changed_at = now(), updated_at = now()
  from target t where c.id = t.id
  returning c.id, c.phone, c.approval_status, c.is_active
), revoked as (
  update private.customer_sessions s set revoked_at = now()
  from changed c where s.customer_id = c.id and s.revoked_at is null
  returning s.id
), logged as (
  insert into private.audit_logs(event_type, actor_type, outcome, metadata)
  select 'CUSTOMER_PASSWORD_RESET', 'SYSTEM', 'SUCCESS',
    jsonb_build_object('customer_id', c.id::text, 'method', 'OWNER_SQL',
      'sessions_revoked', (select count(*) from revoked))
  from changed c returning id
)
select 'CUSTOMER_PASSWORD_RESET' as result, c.phone, c.approval_status, c.is_active,
  (select count(*) from revoked) as sessions_revoked
from changed c where exists(select 1 from logged);
`;
}

async function main() {
  if (process.argv.includes("--help")) {
    console.log("node scripts/prepare-customer-password-reset.mjs --phone=0368878419");
    console.log("Nhập mật khẩu mới trên máy. Công cụ chỉ tạo SQL, không kết nối database.");
    return;
  }
  const phone = process.argv.find(value => value.startsWith("--phone="))?.slice(8);
  if (!phone || !/^0\d{9,10}$/.test(phone))
    throw new Error("Thiếu SĐT hợp lệ. Dùng --phone=0368878419.");
  console.log(`Chuẩn bị đặt lại mật khẩu khách ${phone}. Giữ nguyên quyền và gói OTP.`);
  console.log("Chỉ tạo file SQL trên máy; chưa thay đổi database. Các phiên web cũ sẽ bị thu hồi khi áp dụng SQL.");
  let password;
  while (true) {
    password = await passwordPrompt({ message: "Mật khẩu mới (12–128 ký tự):", mask: "*" });
    if (password.length < 12 || password.length > 128) {
      console.log("Mật khẩu cần từ 12 đến 128 ký tự.");
      continue;
    }
    const confirmation = await passwordPrompt({ message: "Nhập lại mật khẩu mới:", mask: "*" });
    if (password !== confirmation) {
      console.log("Hai mật khẩu chưa khớp. Vui lòng nhập lại.");
      continue;
    }
    break;
  }
  const passwordHash = await hash(password, ARGON_OPTIONS);
  if (!(await verify(passwordHash, password, ARGON_OPTIONS))) throw new Error("Password hash verification failed");
  const sql = customerPasswordResetSql(phone, passwordHash);
  const directory = path.resolve(".secrets");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const output = path.join(directory, `customer-password-reset-${Date.now()}.sql`);
  await writeFile(output, sql, { encoding: "utf8", mode: 0o600, flag: "wx" });
  console.log(`Đã tạo: ${output}`);
  console.log("Mở file vừa tạo, copy toàn bộ và chạy trong Supabase SQL Editor của đúng website.");
  console.log("Kết quả phải có CUSTOMER_PASSWORD_RESET và đúng SĐT. Sau đó đăng nhập bằng mật khẩu mới.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    // Do not print errors from password prompts, Argon2, or file writes: they
    // may carry input data. Validation failures above contain no credentials.
    console.error(error instanceof Error && error.message.startsWith("Thiếu SĐT")
      ? error.message : "Chưa tạo được file đặt lại mật khẩu. Database không bị thay đổi.");
    process.exitCode = 1;
  });
}
