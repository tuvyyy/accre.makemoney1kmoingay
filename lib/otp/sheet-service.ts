import "server-only";
import { database, withTransaction } from "@/lib/database";
import { encryptServerSecret, decryptServerSecret, encryptTotpSecret, decryptTotpSecret } from "@/lib/security/crypto";
import { parseTotpInput } from "./totp-service";
import { sheetInstant } from "./sheet-policy";
import type { OtpSheetAccount, OtpSheetCustomer, OtpSheetData, OtpSheetGrant } from "@/types/otp-sheet";

export class SheetInputError extends Error {}
function uuid(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new SheetInputError("Dòng đã chọn không hợp lệ.");
  return value;
}
function text(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u001f]/.test(value)) throw new SheetInputError("Nội dung ô chưa hợp lệ.");
  return value;
}

export async function getOtpSheet(): Promise<OtpSheetData> {
  const sql = database();
  const [accounts, customers, grants] = await Promise.all([
    sql<OtpSheetAccount[]>`select a.id,a.email,a.status,coalesce(m.account_type,'ACC SHARE') as account_type,
      coalesce(m.recorded_on,(a.created_at at time zone 'Asia/Ho_Chi_Minh')::date)::text as recorded_on,
      m.purchased_on::text,(m.password_ciphertext is not null) as password_configured,
      (a.totp_secret_ciphertext is not null) as totp_configured
      from otp.accounts a left join private.otp_sheet_accounts m on m.account_id=a.id
      where a.normalized_email not like '__deleted__%'
      order by a.created_at,a.email`,
    sql<OtpSheetCustomer[]>`select id,name,phone,email,approval_status,is_active from private.customers
      where password_hash is not null order by coalesce(name,phone,email),id`,
    sql<OtpSheetGrant[]>`select id,account_id,customer_id,assigned_at::text,expires_at::text,status
      from private.otp_access_grants where status='ACTIVE' order by assigned_at,id`,
  ]);
  return { accounts, customers, grants, now: Date.now() };
}

export async function saveSheetAccount(body: Record<string, unknown>) {
  const id = body.id ? uuid(body.id) : null;
  const email = text(body.email, 254).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new SheetInputError("Email tài khoản chưa hợp lệ.");
  const accountType = text(body.accountType, 40).trim();
  if (!accountType) throw new SheetInputError("Nhập loại tài khoản.");
  const recordedOn = text(body.recordedOn, 10), purchasedOn = body.purchasedOn ? text(body.purchasedOn, 10) : null;
  if (!sheetInstant(recordedOn) || (purchasedOn && !sheetInstant(purchasedOn))) throw new SheetInputError("Date hoặc Date mua chưa hợp lệ.");
  const password = body.password === undefined ? "" : text(body.password, 1024);
  const totp = body.totp === undefined ? "" : text(body.totp, 2048).trim();
  if (!id && !totp) throw new SheetInputError("Nhập 2FA cho tài khoản mới.");
  let parsed: ReturnType<typeof parseTotpInput> | undefined;
  if (totp) {
    try { parsed = parseTotpInput(totp); } catch { throw new SheetInputError("2FA không hợp lệ. Nhập khóa TOTP hoặc otpauth URL."); }
  }
  const encrypted = parsed ? encryptTotpSecret(parsed.secretBase32) : null;
  const encryptedPassword = password ? encryptServerSecret(password) : null;
  return withTransaction(async tx => {
    let accountId = id;
    if (accountId) {
      const rows = await tx`update otp.accounts set email=${email},normalized_email=${email.toLowerCase()},updated_at=now() where id=${accountId} returning id`;
      if (!rows.length) throw new SheetInputError("Acc không còn tồn tại. Tải lại bảng để kiểm tra.");
      if (encrypted && parsed) {
        await tx`update otp.accounts set
          totp_secret_ciphertext=${encrypted.ciphertext},totp_secret_iv=${encrypted.iv},totp_secret_auth_tag=${encrypted.authTag},totp_key_version=${encrypted.keyVersion},
          totp_algorithm=${parsed.algorithm},totp_digits=${parsed.digits},totp_period=${parsed.period},updated_at=now() where id=${accountId}`;
      }
    } else {
      if (!encrypted || !parsed) throw new SheetInputError("Nhập 2FA cho tài khoản mới.");
      const [row] = await tx<{ id: string }[]>`insert into otp.accounts(
        email,normalized_email,status,max_users,
        totp_secret_ciphertext,totp_secret_iv,totp_secret_auth_tag,totp_key_version,
        totp_algorithm,totp_digits,totp_period
      ) values(
        ${email},${email.toLowerCase()},'ACTIVE',6,
        ${encrypted.ciphertext},${encrypted.iv},${encrypted.authTag},${encrypted.keyVersion},
        ${parsed.algorithm},${parsed.digits},${parsed.period}
      ) returning id`;
      accountId = row.id;
    }
    await tx`insert into private.otp_sheet_accounts(account_id,account_type,recorded_on,purchased_on)
      values(${accountId},${accountType},${recordedOn}::date,${purchasedOn}::date)
      on conflict(account_id) do update set account_type=excluded.account_type,recorded_on=excluded.recorded_on,purchased_on=excluded.purchased_on`;
    if (encryptedPassword) await tx`update private.otp_sheet_accounts set
      password_ciphertext=${encryptedPassword.ciphertext},password_iv=${encryptedPassword.iv},password_auth_tag=${encryptedPassword.authTag},password_key_version=${encryptedPassword.keyVersion} where account_id=${accountId}`;
    await tx`insert into private.audit_logs(event_type,actor_type,outcome,metadata) values('OTP_SHEET_ACCOUNT_SAVE','ADMIN','SUCCESS',${tx.json({ accountId })})`;
    return accountId;
  });
}

export async function saveSheetGrant(body: Record<string, unknown>) {
  const id = body.id ? uuid(body.id) : null, accountId = uuid(body.accountId), customerId = uuid(body.customerId);
  const start = sheetInstant(text(body.startsOn, 10)), end = sheetInstant(text(body.endsOn, 10), true);
  if (!start || !end || Date.parse(start) >= Date.parse(end)) throw new SheetInputError("Ngày hết hạn phải bằng hoặc sau ngày bắt đầu.");
  return withTransaction(async tx => {
    const [account] = await tx<{ max_users: number; status: string }[]>`select max_users,status from otp.accounts where id=${accountId} for update`;
    if (!account || account.status !== "ACTIVE") throw new SheetInputError("Acc đang tạm dừng hoặc không tồn tại.");
    const [customer] = await tx`select id from private.customers where id=${customerId} and is_active=true and approval_status='APPROVED' for update`;
    if (!customer) throw new SheetInputError("Chỉ chọn khách đã được duyệt và đang hoạt động.");
    const [usage] = await tx<{ count: number }[]>`select count(*)::int as count from private.otp_access_grants
      where account_id=${accountId} and status='ACTIVE' and expires_at>now() and (${id}::uuid is null or id<>${id})`;
    if (Date.parse(end) > Date.now() && usage.count >= account.max_users) throw new SheetInputError("Acc đã đủ số khách được cấp quyền.");
    async function activateGrant() {
      const [row] = await tx<{ id: string }[]>`insert into private.otp_access_grants(account_id,customer_id,assigned_at,expires_at)
        values(${accountId},${customerId},${start},${end})
        on conflict(customer_id,account_id) do update set status='ACTIVE',assigned_at=excluded.assigned_at,expires_at=excluded.expires_at,revoked_at=null
        where private.otp_access_grants.status='REVOKED' returning id`;
      if (!row) throw new SheetInputError("Khách đã được gắn với acc này. Sửa dòng đang có thay vì thêm trùng.");
      return row.id;
    }
    let grantId = id;
    if (id) {
      const [current] = await tx<{ customer_id: string }[]>`select customer_id from private.otp_access_grants where id=${id} and account_id=${accountId} and status='ACTIVE' for update`;
      if (!current) throw new SheetInputError("Dòng khách đã bị xóa hoặc không còn tồn tại. Thêm lại khách bằng nút + Khách.");
      if (current.customer_id === customerId) {
        await tx`update private.otp_access_grants set assigned_at=${start},expires_at=${end} where id=${id} and account_id=${accountId}`;
      } else {
        await tx`update private.otp_access_grants set status='REVOKED',revoked_at=now() where id=${id} and account_id=${accountId}`;
        grantId = await activateGrant();
      }
    } else {
      grantId = await activateGrant();
    }
    await tx`insert into private.audit_logs(event_type,actor_type,outcome,metadata) values('OTP_SHEET_GRANT_SAVE','ADMIN','SUCCESS',${tx.json({ accountId, grantId, customerId, previousGrantId: id })})`;
    return grantId;
  });
}

export async function deleteSheetGrant(body: Record<string, unknown>) {
  const id = uuid(body.id), accountId = uuid(body.accountId);
  return withTransaction(async tx => {
    const [account] = await tx`select id from otp.accounts where id=${accountId} for update`;
    if (!account) throw new SheetInputError("Acc không còn tồn tại.");
    const [grant] = await tx<{ customer_id: string; status: string }[]>`select customer_id,status from private.otp_access_grants where id=${id} and account_id=${accountId} for update`;
    if (!grant) throw new SheetInputError("Không tìm thấy dòng khách thuộc acc này. Tải lại bảng để kiểm tra.");
    if (grant.status === "REVOKED") return id;
    await tx`update private.otp_access_grants set status='REVOKED',revoked_at=now() where id=${id} and account_id=${accountId}`;
    await tx`insert into private.audit_logs(event_type,actor_type,outcome,metadata)
      values('OTP_SHEET_GRANT_DELETE','ADMIN','SUCCESS',${tx.json({ accountId, grantId: id, customerId: grant.customer_id })})`;
    return id;
  });
}

export async function revealSheetSecret(body: Record<string, unknown>) {
  const id = uuid(body.id);
  if (body.field === "password") {
    const [row] = await database()`select password_ciphertext as ciphertext,password_iv as iv,password_auth_tag as auth_tag,password_key_version as key_version from private.otp_sheet_accounts where account_id=${id}`;
    return row?.ciphertext ? decryptServerSecret({ ciphertext: row.ciphertext, iv: row.iv, authTag: row.auth_tag, keyVersion: row.key_version }) : "";
  }
  if (body.field !== "totp") throw new SheetInputError("Ô đã chọn không hợp lệ.");
  const [row] = await database()`select totp_secret_ciphertext as ciphertext,totp_secret_iv as iv,totp_secret_auth_tag as auth_tag,totp_key_version as key_version from otp.accounts where id=${id}`;
  return row?.ciphertext ? decryptTotpSecret({ ciphertext: row.ciphertext, iv: row.iv, authTag: row.auth_tag, keyVersion: row.key_version }) : "";
}
