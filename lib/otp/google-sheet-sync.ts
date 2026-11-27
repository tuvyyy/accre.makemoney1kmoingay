import "server-only";
import { withTransaction } from "@/lib/database";
import { encryptServerSecret, encryptTotpSecret } from "@/lib/security/crypto";
import { normalizePhone } from "@/lib/otp/portal-policy";
import { sheetDate, sheetInstant } from "@/lib/otp/sheet-policy";
import { parseTotpInput } from "@/lib/otp/totp-service";

export type GoogleSheetGrantInput = {
  customerName?: string | null;
  phone?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
};

export type GoogleSheetAccountInput = {
  email: string;
  password?: string | null;
  totp?: string | null;
  accountType: string;
  status?: string | null;
  recordedOn?: string | null;
  purchasedOn?: string | null;
  grants: GoogleSheetGrantInput[];
};

export type GoogleSheetSyncPayload = {
  sheetName?: string;
  revokeMissingGrants?: boolean;
  accounts: GoogleSheetAccountInput[];
};

export type GoogleSheetSyncSummary = {
  accountsReceived: number;
  accountsIgnoredNonShare: number;
  accountsCreated: number;
  accountsUpdated: number;
  grantsSynced: number;
  grantsRevoked: number;
  skippedNoPhone: number;
  unmatchedCustomers: Array<{ email: string; phone: string; customerName: string | null }>;
  unapprovedCustomers: Array<{ email: string; phone: string; customerName: string | null; status: string }>;
  warnings: string[];
};

export class GoogleSheetSyncInputError extends Error {}

const MAX_ACCOUNTS_PER_SYNC = 500;
const MAX_GRANTS_PER_ACCOUNT = 20;

export function isAccShareType(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  return raw.trim().replace(/\s+/g, " ").toUpperCase() === "ACC SHARE";
}

export function normalizeSheetAccountStatus(raw: unknown): "ACTIVE" | "DISABLED" | "DEAD" {
  if (typeof raw !== "string") return "ACTIVE";
  const value = raw.trim().toLocaleLowerCase("vi");
  if (!value || value === "sống" || value === "song" || value === "live" || value === "active") {
    return "ACTIVE";
  }
  if (value === "đi" || value === "di" || value === "die" || value === "dead") {
    return "DEAD";
  }
  if (value === "tạm dừng" || value === "tam dung" || value === "disabled" || value === "pause" || value === "khóa") {
    return "DISABLED";
  }
  return "ACTIVE";
}

export function normalizeSheetDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value);
  if (ymd) {
    const candidate = `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
    return sheetInstant(candidate) ? candidate : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(value);
  if (dmy) {
    const candidate = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return sheetInstant(candidate) ? candidate : null;
  }

  // ISO timestamp fallback
  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) {
    const candidate = sheetDate(new Date(parsed).toISOString());
    return sheetInstant(candidate) ? candidate : null;
  }

  return null;
}

/**
 * Normalizes a phone coming from Google Sheets / Excel.
 * Handles +84, 84, separators, and 9-digit Vietnam mobile numbers where Sheets
 * stripped the leading 0 (e.g. 901234567 -> 0901234567).
 * Also extracts a phone embedded inside a label like "Bích Nhi - 0901234567".
 */
export function normalizeSheetPhone(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return normalizeSheetPhone(String(Math.trunc(raw)));
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const direct = normalizePhone(trimmed);
  if (direct) return direct;

  const compact = trimmed.replace(/[\s().-]/g, "");
  // 84xxxxxxxxx without leading +
  if (/^84\d{9,10}$/.test(compact)) {
    return normalizePhone(`0${compact.slice(2)}`);
  }
  // 9-digit mobile with leading 0 stripped by spreadsheet number formatting
  if (/^[1-9]\d{8}$/.test(compact)) {
    return normalizePhone(`0${compact}`);
  }

  // Embedded phone inside free text like "Bích Nhi - 0901 234 567"
  const embedded = trimmed.match(/(?:\+?84|0)(?:[\s().-]*\d){9,10}/);
  if (embedded) {
    return normalizePhone(embedded[0].replace(/^84/, "0"));
  }

  return null;
}

function cleanCustomerName(rawName: unknown, phone: string | null): string | null {
  if (typeof rawName !== "string") return null;
  let name = rawName.trim();
  if (!name) return null;
  if (phone) {
    name = name
      .replace(/(?:\+?84|0)(?:[\s().-]*\d){9,10}/g, "")
      .replace(/[-–—|•·()[\]]+\s*$/g, "")
      .replace(/^\s*[-–—|•·()[\]]+/g, "")
      .trim();
  }
  if (!name || name.length > 100 || /[\u0000-\u001f]/.test(name)) return null;
  return name;
}

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > max || /[\u0000-\u001f]/.test(trimmed)) return "";
  return trimmed;
}

export function parseGoogleSheetSyncPayload(raw: unknown): GoogleSheetSyncPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new GoogleSheetSyncInputError("Dữ liệu đồng bộ không đúng định dạng JSON object.");
  }
  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.accounts)) {
    throw new GoogleSheetSyncInputError("Thiếu danh sách tài khoản (accounts).");
  }
  if (body.accounts.length > MAX_ACCOUNTS_PER_SYNC) {
    throw new GoogleSheetSyncInputError(`Tối đa ${MAX_ACCOUNTS_PER_SYNC} tài khoản mỗi lần đồng bộ.`);
  }

  const accounts: GoogleSheetAccountInput[] = [];
  for (const item of body.accounts) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const email = cleanText(record.email, 254);
    const accountType = cleanText(record.accountType, 60);
    const rawGrants = Array.isArray(record.grants) ? record.grants.slice(0, MAX_GRANTS_PER_ACCOUNT) : [];
    const grants: GoogleSheetGrantInput[] = rawGrants
      .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object" && !Array.isArray(g)))
      .map((g) => ({
        customerName: typeof g.customerName === "string" ? g.customerName : null,
        phone: typeof g.phone === "string" || typeof g.phone === "number" ? String(g.phone) : null,
        startsOn: typeof g.startsOn === "string" ? g.startsOn : null,
        endsOn: typeof g.endsOn === "string" ? g.endsOn : null,
      }));

    accounts.push({
      email,
      password: typeof record.password === "string" ? record.password : null,
      totp: typeof record.totp === "string" ? record.totp : null,
      accountType,
      status: typeof record.status === "string" ? record.status : null,
      recordedOn: typeof record.recordedOn === "string" ? record.recordedOn : null,
      purchasedOn: typeof record.purchasedOn === "string" ? record.purchasedOn : null,
      grants,
    });
  }

  return {
    sheetName: cleanText(body.sheetName, 80) || "GPT PLUS",
    revokeMissingGrants: body.revokeMissingGrants === true,
    accounts,
  };
}

export async function syncGoogleSheetOtpAccounts(
  payload: GoogleSheetSyncPayload,
  meta?: { ip?: string | null; userAgent?: string | null },
): Promise<GoogleSheetSyncSummary> {
  const summary: GoogleSheetSyncSummary = {
    accountsReceived: payload.accounts.length,
    accountsIgnoredNonShare: 0,
    accountsCreated: 0,
    accountsUpdated: 0,
    grantsSynced: 0,
    grantsRevoked: 0,
    skippedNoPhone: 0,
    unmatchedCustomers: [],
    unapprovedCustomers: [],
    warnings: [],
  };

  const today = sheetDate(new Date().toISOString());

  for (const acc of payload.accounts) {
    if (!isAccShareType(acc.accountType)) {
      summary.accountsIgnoredNonShare += 1;
      continue;
    }

    const email = acc.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      summary.warnings.push(`Bỏ qua dòng có email không hợp lệ: "${email || "(trống)"}".`);
      continue;
    }

    const normalizedEmail = email.toLowerCase();
    const accountStatus = normalizeSheetAccountStatus(acc.status);
    const recordedOn = normalizeSheetDate(acc.recordedOn) ?? today;
    const purchasedOn = normalizeSheetDate(acc.purchasedOn);
    const rawPassword = typeof acc.password === "string" && acc.password.length <= 1024 && !/[\u0000-\u001f]/.test(acc.password)
      ? acc.password.trim()
      : "";
    const rawTotp = typeof acc.totp === "string" && acc.totp.length <= 2048 && !/[\u0000-\u001f]/.test(acc.totp)
      ? acc.totp.trim()
      : "";

    let parsedTotp: ReturnType<typeof parseTotpInput> | null = null;
    if (rawTotp) {
      try {
        parsedTotp = parseTotpInput(rawTotp);
      } catch {
        summary.warnings.push(`Acc ${email}: mã 2FA không hợp lệ, giữ nguyên 2FA cũ (nếu có).`);
      }
    }

    const encryptedTotp = parsedTotp ? encryptTotpSecret(parsedTotp.secretBase32) : null;
    const encryptedPassword = rawPassword ? encryptServerSecret(rawPassword) : null;

    await withTransaction(async (tx) => {
      const [existing] = await tx<{ id: string; max_users: number }[]>`
        select id, max_users from otp.accounts
        where normalized_email = ${normalizedEmail}
        for update
      `;

      let accountId: string;
      const desiredCapacity = Math.max(6, acc.grants.length);

      if (existing) {
        accountId = existing.id;
        await tx`
          update otp.accounts
          set email = ${email},
              status = ${accountStatus},
              max_users = greatest(max_users, ${desiredCapacity}),
              updated_at = now()
          where id = ${accountId}
        `;
        summary.accountsUpdated += 1;
      } else {
        if (!encryptedTotp || !parsedTotp) {
          summary.warnings.push(`Acc mới ${email}: chưa có mã 2FA hợp lệ nên chưa thể tạo mới.`);
          return;
        }
        const [inserted] = await tx<{ id: string }[]>`
          insert into otp.accounts (
            email, normalized_email, status, max_users,
            totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_key_version,
            totp_algorithm, totp_digits, totp_period
          ) values (
            ${email}, ${normalizedEmail}, ${accountStatus}, ${desiredCapacity},
            ${encryptedTotp.ciphertext}, ${encryptedTotp.iv}, ${encryptedTotp.authTag}, ${encryptedTotp.keyVersion},
            ${parsedTotp.algorithm}, ${parsedTotp.digits}, ${parsedTotp.period}
          )
          returning id
        `;
        accountId = inserted.id;
        summary.accountsCreated += 1;
      }

      if (existing && encryptedTotp && parsedTotp) {
        await tx`
          update otp.accounts
          set totp_secret_ciphertext = ${encryptedTotp.ciphertext},
              totp_secret_iv = ${encryptedTotp.iv},
              totp_secret_auth_tag = ${encryptedTotp.authTag},
              totp_key_version = ${encryptedTotp.keyVersion},
              totp_algorithm = ${parsedTotp.algorithm},
              totp_digits = ${parsedTotp.digits},
              totp_period = ${parsedTotp.period},
              updated_at = now()
          where id = ${accountId}
        `;
      }

      await tx`
        insert into private.otp_sheet_accounts (account_id, account_type, recorded_on, purchased_on)
        values (${accountId}, 'ACC SHARE', ${recordedOn}::date, ${purchasedOn}::date)
        on conflict (account_id) do update
          set account_type = 'ACC SHARE',
              recorded_on = excluded.recorded_on,
              purchased_on = coalesce(excluded.purchased_on, private.otp_sheet_accounts.purchased_on)
      `;

      if (encryptedPassword) {
        await tx`
          update private.otp_sheet_accounts
          set password_ciphertext = ${encryptedPassword.ciphertext},
              password_iv = ${encryptedPassword.iv},
              password_auth_tag = ${encryptedPassword.authTag},
              password_key_version = ${encryptedPassword.keyVersion}
          where account_id = ${accountId}
        `;
      }

      const matchedCustomerIds = new Set<string>();
      let accountHasUnresolvedRows = false;

      for (const grant of acc.grants) {
        const phone = normalizeSheetPhone(grant.phone) ?? normalizeSheetPhone(grant.customerName);
        const nameFromSheet = cleanCustomerName(grant.customerName, phone);

        // Completely empty row inside a merged block
        if (!phone && !nameFromSheet) continue;

        if (!phone) {
          summary.skippedNoPhone += 1;
          accountHasUnresolvedRows = true;
          continue;
        }

        const startsOn = normalizeSheetDate(grant.startsOn);
        const endsOn = normalizeSheetDate(grant.endsOn);
        const startIso = startsOn ? sheetInstant(startsOn, false) : null;
        const endIso = endsOn ? sheetInstant(endsOn, true) : null;

        if (!startIso || !endIso || Date.parse(startIso) >= Date.parse(endIso)) {
          accountHasUnresolvedRows = true;
          summary.warnings.push(`Acc ${email} · ${phone}: ngày bắt đầu/hết hạn chưa hợp lệ.`);
          continue;
        }

        const [customer] = await tx<{
          id: string;
          name: string | null;
          phone: string | null;
          approval_status: string;
          is_active: boolean;
        }[]>`
          select id, name, phone, approval_status, is_active
          from private.customers
          where phone = ${phone} or contact = ${phone}
          limit 1
        `;

        if (!customer) {
          accountHasUnresolvedRows = true;
          summary.unmatchedCustomers.push({ email, phone, customerName: nameFromSheet });
          continue;
        }

        if (customer.approval_status !== "APPROVED" || !customer.is_active) {
          accountHasUnresolvedRows = true;
          summary.unapprovedCustomers.push({
            email,
            phone,
            customerName: nameFromSheet ?? customer.name,
            status: !customer.is_active ? "SUSPENDED" : customer.approval_status,
          });
          continue;
        }

        // Fill customer display name on web if it's still empty or just their phone number
        if (nameFromSheet && (!customer.name?.trim() || customer.name.trim() === phone)) {
          await tx`
            update private.customers
            set name = ${nameFromSheet}, updated_at = now()
            where id = ${customer.id}
          `;
        }

        await tx`
          insert into private.otp_access_grants (account_id, customer_id, status, assigned_at, expires_at, revoked_at)
          values (${accountId}, ${customer.id}, 'ACTIVE', ${startIso}, ${endIso}, null)
          on conflict (customer_id, account_id) do update
            set status = 'ACTIVE',
                assigned_at = excluded.assigned_at,
                expires_at = excluded.expires_at,
                revoked_at = null
        `;

        matchedCustomerIds.add(customer.id);
        summary.grantsSynced += 1;
      }

      // Safe revocation: only revoke missing grants when explicitly requested AND
      // every customer row on this account was cleanly resolved (no missing phones).
      if (payload.revokeMissingGrants && !accountHasUnresolvedRows) {
        const keepIds = Array.from(matchedCustomerIds);
        const revoked = keepIds.length > 0
          ? await tx<{ id: string }[]>`
              update private.otp_access_grants
              set status = 'REVOKED', revoked_at = now()
              where account_id = ${accountId}
                and status = 'ACTIVE'
                and customer_id not in ${tx(keepIds)}
              returning id
            `
          : await tx<{ id: string }[]>`
              update private.otp_access_grants
              set status = 'REVOKED', revoked_at = now()
              where account_id = ${accountId}
                and status = 'ACTIVE'
              returning id
            `;
        summary.grantsRevoked += revoked.length;
      }
    });
  }

  // Record a safe, secret-free audit log entry
  await withTransaction(async (tx) => {
    await tx`
      insert into private.audit_logs (event_type, actor_type, outcome, ip, user_agent, metadata)
      values (
        'GOOGLE_SHEET_OTP_SYNC',
        'SYSTEM',
        'SUCCESS',
        ${meta?.ip ?? null},
        ${meta?.userAgent ?? null},
        ${tx.json({
          sheetName: payload.sheetName,
          revokeMissingGrants: Boolean(payload.revokeMissingGrants),
          accountsCreated: summary.accountsCreated,
          accountsUpdated: summary.accountsUpdated,
          accountsIgnoredNonShare: summary.accountsIgnoredNonShare,
          grantsSynced: summary.grantsSynced,
          grantsRevoked: summary.grantsRevoked,
          skippedNoPhone: summary.skippedNoPhone,
          unmatchedCount: summary.unmatchedCustomers.length,
          unapprovedCount: summary.unapprovedCustomers.length,
          warningCount: summary.warnings.length,
        })}
      )
    `;
  }).catch(() => undefined);

  return summary;
}
