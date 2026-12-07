import "server-only";
import { database, withTransaction, withDatabaseReadRetry } from "@/lib/database";
import { encryptTotpSecret } from "@/lib/security/crypto";
import { parseTotpInput } from "@/lib/otp/totp-service";
import { saveMonitorPassword } from "@/lib/chatgpt-monitor/service";
import { validateMonitorPassword } from "@/lib/chatgpt-monitor/import";

export type AccountStatus = "ACTIVE" | "DISABLED" | "DEAD";

export type AccountSummary = {
  id: string;
  email: string;
  normalized_email?: string;
  label: string | null;
  external_id: string | null;
  max_users?: number;
  status: AccountStatus;
  totp_configured: boolean;
  totp_algorithm: string;
  totp_digits: number;
  totp_period: number;
  created_at: string;
  updated_at: string;
  last_otp_request_at: string | null;
  total_otp_requests: number;
};

export type AccountDetail = AccountSummary;

export async function createAccount(input: {
  email: string;
  totpInput: string;
  maxUsers?: number;
  label?: string | null;
  externalId?: string | null;
  status?: AccountStatus;
}): Promise<{ id: string }> {
  const email = input.email.trim();
  const normalizedEmail = email.toLowerCase();
  if (!email || !email.includes("@")) {
    throw new Error("Invalid email address");
  }

  const parsedTotp = parseTotpInput(input.totpInput);
  const encrypted = encryptTotpSecret(parsedTotp.secretBase32);
  const maxUsers = Number(input.maxUsers) > 0 ? Math.floor(Number(input.maxUsers)) : 6;
  const status: AccountStatus = input.status ?? "ACTIVE";

  const sql = database();
  const [created] = await sql<{ id: string }[]>`
    insert into otp.accounts (
      email, normalized_email, label, external_id,
      totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_key_version,
      totp_algorithm, totp_digits, totp_period,
      max_users, status
    ) values (
      ${email}, ${normalizedEmail}, ${input.label?.trim() || null}, ${input.externalId?.trim() || null},
      ${encrypted.ciphertext}, ${encrypted.iv}, ${encrypted.authTag}, ${encrypted.keyVersion},
      ${parsedTotp.algorithm}, ${parsedTotp.digits}, ${parsedTotp.period},
      ${maxUsers}, ${status}
    )
    returning id
  `;

  return { id: created.id };
}

export const DELETED_ACCOUNT_EMAIL_PREFIX = "__deleted__";

export async function deleteAccount(accountId: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    const [existing] = await tx<{ id: string; email: string; normalized_email: string }[]>`
      select id, email, normalized_email
      from otp.accounts
      where id = ${accountId}
        and normalized_email not like ${`${DELETED_ACCOUNT_EMAIL_PREFIX}%`}
      for update
    `;
    if (!existing) return false;

    // 1. Revoke any active portal grants immediately so customers can no longer request OTP
    try {
      await tx.savepoint(async (sp) => {
        await sp`
          update private.otp_access_grants
          set status = 'REVOKED', revoked_at = now()
          where account_id = ${accountId}
            and status = 'ACTIVE'
        `;
      });
    } catch {
      // Ignore if portal table is absent in a minimal local environment
    }

    // 2. Clean up monitor config and legacy grants in savepoints
    try {
      await tx.savepoint(async (sp) => {
        await sp`delete from otp.chatgpt_monitors where account_id = ${accountId}`;
      });
    } catch {
      // Ignore if monitor table is absent
    }
    try {
      await tx.savepoint(async (sp) => {
        await sp`delete from otp.account_grants where account_id = ${accountId}`;
      });
    } catch {
      // Ignore if legacy grants table is absent
    }

    // 3. Attempt hard delete first. If historical grants or append-only OTP audit events
    //    reference this account (FK violation 23503), cleanly archive the row and release
    //    its email so it vanishes from all active tables while preserving audit history.
    try {
      await tx.savepoint(async (sp) => {
        await sp`delete from otp.accounts where id = ${accountId}`;
      });
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== "23503" && code !== "42501") {
        throw err;
      }

      const archivedNormalizedEmail = `${DELETED_ACCOUNT_EMAIL_PREFIX}${accountId}__${existing.normalized_email}`;
      const archivedEmail = existing.email.startsWith("[Đã xóa] ")
        ? existing.email
        : `[Đã xóa] ${existing.email}`;

      try {
        await tx.savepoint(async (sp) => {
          await sp`
            update private.otp_sheet_accounts
            set password_ciphertext = null,
                password_iv = null,
                password_auth_tag = null
            where account_id = ${accountId}
          `;
        });
      } catch {
        // Non-fatal
      }

      await tx`
        update otp.accounts
        set email = ${archivedEmail},
            normalized_email = ${archivedNormalizedEmail},
            status = 'DEAD',
            updated_at = now()
        where id = ${accountId}
      `;
      return true;
    }
  });
}

export async function updateAccount(
  accountId: string,
  input: {
    label?: string | null;
    externalId?: string | null;
    maxUsers?: number;
    status?: AccountStatus;
    newTotpInput?: string;
    chatgptPassword?: string;
  },
): Promise<boolean> {
  const password = validateMonitorPassword(input.chatgptPassword);
  return withTransaction(async (tx) => {
    const [account] = await tx<{ normalized_email: string }[]>`select normalized_email from otp.accounts where id=${accountId} for update`;
    if (!account) return false;
    if (input.newTotpInput && input.newTotpInput.trim()) {
      const parsedTotp = parseTotpInput(input.newTotpInput);
      const encrypted = encryptTotpSecret(parsedTotp.secretBase32);

      await tx`
        update otp.accounts set
          totp_secret_ciphertext = ${encrypted.ciphertext},
          totp_secret_iv = ${encrypted.iv},
          totp_secret_auth_tag = ${encrypted.authTag},
          totp_key_version = ${encrypted.keyVersion},
          totp_algorithm = ${parsedTotp.algorithm},
          totp_digits = ${parsedTotp.digits},
          totp_period = ${parsedTotp.period},
          updated_at = now()
        where id = ${accountId}
      `;
    }

    const updates: Record<string, unknown> = {};
    if (input.label !== undefined) updates.label = input.label?.trim() || null;
    if (input.externalId !== undefined) updates.external_id = input.externalId?.trim() || null;
    if (input.maxUsers !== undefined && Number(input.maxUsers) > 0) updates.max_users = Math.floor(Number(input.maxUsers));
    if (input.status !== undefined) updates.status = input.status;

    if (Object.keys(updates).length > 0) {
      await tx`
        update otp.accounts set
          ${tx(updates)},
          updated_at = now()
        where id = ${accountId}
      `;
    }

    if (password !== null) await saveMonitorPassword(tx, accountId, account.normalized_email, password);
    return true;
  });
}

export async function getAccountById(accountId: string): Promise<AccountDetail | null> {
  const sql = database();
  const [row] = await sql<Array<{
    id: string;
    email: string;
    normalized_email: string;
    label: string | null;
    external_id: string | null;
    status: AccountStatus;
    totp_algorithm: string;
    totp_digits: number | string;
    totp_period: number | string;
    created_at: string;
    updated_at: string;
    totp_configured: boolean;
    last_otp_request_at: string | null;
    total_otp_requests: number | string;
  }>>`
    select
      a.id, a.email, a.normalized_email, a.label, a.external_id, a.status,
      a.totp_algorithm, a.totp_digits, a.totp_period,
      a.created_at::text, a.updated_at::text,
      (a.totp_secret_ciphertext is not null and octet_length(a.totp_secret_ciphertext) > 0) as totp_configured,
      (
        select max(created_at)::text from otp.audit_logs l
        where l.actor_id = a.id or l.metadata->>'email' = a.normalized_email
      ) as last_otp_request_at,
      (
        select count(*)::int from otp.audit_logs l
        where (l.actor_id = a.id or l.metadata->>'email' = a.normalized_email)
          and l.event_type = 'PUBLIC_OTP_SUCCESS'
      ) as total_otp_requests
    from otp.accounts a
    where a.id = ${accountId}
      and a.normalized_email not like ${`${DELETED_ACCOUNT_EMAIL_PREFIX}%`}
    limit 1
  `;

  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    normalized_email: row.normalized_email,
    label: row.label,
    external_id: row.external_id,
    status: row.status,
    totp_configured: Boolean(row.totp_configured),
    totp_algorithm: row.totp_algorithm,
    totp_digits: Number(row.totp_digits),
    totp_period: Number(row.totp_period),
    created_at: row.created_at,
    updated_at: row.updated_at,
    last_otp_request_at: row.last_otp_request_at,
    total_otp_requests: Number(row.total_otp_requests || 0),
  };
}

export async function listAccounts(params: {
  search?: string;
  status?: AccountStatus | "ALL";
  page?: number;
  pageSize?: number;
}): Promise<{
  items: AccountSummary[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize || 50));
  const offset = (page - 1) * pageSize;
  const search = params.search?.trim().toLowerCase() || "";
  const status = params.status || "ALL";

  const searchPattern = `%${search.replace(/[%_\\]/g, "\\$&")}%`;

  const rows = await withDatabaseReadRetry((sql) => sql<Array<{
    total_count: number;
    items: AccountSummary[];
  }>>`
    with filtered as (
      select a.*
      from otp.accounts a
      where a.normalized_email not like ${`${DELETED_ACCOUNT_EMAIL_PREFIX}%`}
        and (${status} = 'ALL' or a.status = ${status})
        and (
          ${search} = ''
          or a.normalized_email ilike ${searchPattern} escape '\\'
          or lower(coalesce(a.label, '')) ilike ${searchPattern} escape '\\'
          or lower(coalesce(a.external_id, '')) ilike ${searchPattern} escape '\\'
        )
    ), paged as (
      select
        f.id, f.email, f.normalized_email, f.label, f.external_id, f.status,
        f.totp_algorithm, f.totp_digits, f.totp_period,
        f.created_at::text, f.updated_at::text,
        (f.totp_secret_ciphertext is not null and octet_length(f.totp_secret_ciphertext) > 0) as totp_configured,
        (
          select max(created_at)::text from otp.audit_logs l
          where l.actor_id = f.id or l.metadata->>'email' = f.normalized_email
        ) as last_otp_request_at,
        (
          select count(*)::int from otp.audit_logs l
          where (l.actor_id = f.id or l.metadata->>'email' = f.normalized_email)
            and l.event_type = 'PUBLIC_OTP_SUCCESS'
        ) as total_otp_requests
      from filtered f
      order by f.created_at desc
      limit ${pageSize} offset ${offset}
    )
    select
      (select count(*)::int from filtered) as total_count,
      coalesce(jsonb_agg(to_jsonb(paged)), '[]'::jsonb) as items
    from paged
  `);

  const result = rows[0] || { total_count: 0, items: [] };

  return {
    items: (result.items as AccountSummary[]).map((r) => ({
      ...r,
      total_otp_requests: Number(r.total_otp_requests || 0),
    })),
    total: Number(result.total_count || 0),
    page,
    pageSize,
  };
}
