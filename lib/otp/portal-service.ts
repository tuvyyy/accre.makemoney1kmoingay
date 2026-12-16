import "server-only";
import { customerApprovalRequired } from "@/lib/auth/customer-approval-policy";
import { database, withTransaction } from "@/lib/database";
import {
  hashPassword,
  validatePassword,
  verifyPassword,
} from "@/lib/security/password";
import { decryptTotpSecret } from "@/lib/security/crypto";
import { generateTotpCode } from "./totp-service";
import { withCustomerPlans } from "@/lib/chatgpt-monitor/customer-plan";
import { checkOtpRateLimits } from "@/lib/security/rate-limit";
import { normalizePhone, normalizePortalLoginIdentifier, portalExpiryError, portalRenewalExpiry } from "./portal-policy";
import { writeAuditLog } from "@/lib/security/audit";
import type {
  PortalAccountOption,
  PortalCustomer,
  PortalEvent,
  PortalGrant,
} from "@/types/otp-portal";

export class PortalInputError extends Error {}
export type PortalLoginFailure = "INVALID_IDENTIFIER" | "ACCOUNT_NOT_FOUND" | "PASSWORD_NOT_CONFIGURED" | "PASSWORD_MISMATCH";

export async function listPortalAccountOptions(rawSearch = "") {
  const search = rawSearch.trim().slice(0, 255);
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const items = await database()<PortalAccountOption[]>`
    select id,email,label from otp.accounts
    where status='ACTIVE' and normalized_email ilike ${pattern}
    order by normalized_email,id limit 31`;
  return { items: items.slice(0, 30), hasMore: items.length > 30 };
}

export async function authenticatePortalCustomer(
  identifier: string,
  password: string,
  onFailure?: (reason: PortalLoginFailure) => void,
) {
  const login = normalizePortalLoginIdentifier(identifier);
  if (!login) { onFailure?.("INVALID_IDENTIFIER"); return null; }
  const phone = normalizePhone(login);
  const [customer] = await database()<
    (PortalCustomer & { password_hash: string })[]
  >`
    select id,name,email,phone,approval_status,is_active,password_hash from private.customers
    where (${phone}::text is not null and phone=${phone})
      or (${phone}::text is null and lower(email)=${login}) limit 1`;
  if (!customer) { onFailure?.("ACCOUNT_NOT_FOUND"); return null; }
  if (!customer.password_hash) { onFailure?.("PASSWORD_NOT_CONFIGURED"); return null; }
  if (!(await verifyPassword(customer.password_hash, password))) {
    onFailure?.("PASSWORD_MISMATCH");
    return null;
  }
  if (!customerApprovalRequired() && customer.approval_status === "PENDING" && customer.is_active) {
    // Only verified, active pending accounts qualify. Never revive a rejected
    // or suspended customer, and never bypass password/email verification.
    const [approved] = await database()<PortalCustomer[]>`
      update private.customers set approval_status='APPROVED',approved_at=now(),updated_at=now()
      where id=${customer.id} and approval_status='PENDING' and is_active=true and email_verified_at is not null
      returning id,name,email,phone,approval_status,is_active`;
    if (approved) return approved;
  }
  return customer;
}

export async function createPhoneCustomer(
  rawPhone: string,
  password: string,
  approval: "PENDING" | "APPROVED",
  rawName?: string,
) {
  const phone = normalizePhone(rawPhone);
  if (
    !phone ||
    !validatePassword(password)
  ) {
    throw new PortalInputError(
      "Nhập SĐT hợp lệ và mật khẩu từ 12–128 ký tự.",
    );
  }
  const name = rawName?.trim() || phone;
  const passwordHash = await hashPassword(password);
  try {
    const [row] = await database()<PortalCustomer[]>`
      insert into private.customers(name,contact,phone,password_hash,password_changed_at,is_active,approval_status,approved_at)
      values(${name},${phone},${phone},${passwordHash},now(),true,${approval},
        case when ${approval}='APPROVED' then now() else null end)
      returning id,name,email,phone,approval_status,is_active`;
    return row;
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      throw new PortalInputError("SĐT hoặc thông tin liên hệ đã tồn tại.");
    throw error;
  }
}

export async function listCustomerGrants(customerId: string) {
  return database()<PortalGrant[]>`
    select g.id,g.customer_id,g.account_id,a.email,a.label,g.status,a.status as account_status,
      g.assigned_at::text,g.expires_at::text
    from private.otp_access_grants g join otp.accounts a on a.id=g.account_id
    where g.customer_id=${customerId} and g.status='ACTIVE' order by g.expires_at desc`;
}

export async function getCustomerOtpSummary(customerId: string, name: string | null) {
  const grants = await withCustomerPlans(await listCustomerGrants(customerId));
  return {
    name,
    now: Date.now(),
    grants: grants.map(({ id, email, label, status, account_status, expires_at, assigned_at, plus }) => ({
      id, email, label, status, account_status, expires_at, assigned_at, plus,
    })),
  };
}

export async function updatePortalGrant(input: {
  customerId: string;
  email: string;
  expiresAt: string;
}) {
  const expires = new Date(input.expiresAt);
  if (!/^[0-9a-f-]{36}$/i.test(input.customerId))
    throw new PortalInputError("Khách chưa hợp lệ. Vui lòng chọn lại khách cần cấp acc.");
  const expiryError = portalExpiryError(input.expiresAt);
  if (expiryError) throw new PortalInputError(expiryError);
  return withTransaction(async (tx) => {
    const [account] = await tx<
      { id: string; status: string; max_users: number }[]
    >`
      select id,status,max_users from otp.accounts where normalized_email=${input.email.trim().toLowerCase()} for update`;
    if (!account || account.status !== "ACTIVE")
      throw new PortalInputError(
        "Acc không tồn tại hoặc đang ngừng hoạt động.",
      );
    const [customer] =
      await tx`select id from private.customers where id=${input.customerId}
      and approval_status='APPROVED' and is_active=true for update`;
    if (!customer)
      throw new PortalInputError("Khách chưa được duyệt hoặc đang bị khóa.");
    const [usage] = await tx<
      { count: number }[]
    >`select count(*)::int as count from private.otp_access_grants
      where account_id=${account.id} and customer_id<>${input.customerId} and status='ACTIVE' and expires_at>now()`;
    if (Number(usage.count) >= account.max_users)
      throw new PortalInputError(
        "Acc đã đủ số khách được cấp quyền. Kiểm tra sức chứa của acc.",
      );
    const [grant] = await tx<{ id: string }[]>`
      insert into private.otp_access_grants(customer_id,account_id,expires_at)
      values(${input.customerId},${account.id},${expires.toISOString()})
      on conflict(customer_id,account_id) do update set status='ACTIVE',assigned_at=excluded.assigned_at,expires_at=excluded.expires_at,revoked_at=null
      where private.otp_access_grants.status='REVOKED'
      returning id`;
    if (!grant) throw new PortalInputError("Khách đã có gói của acc này. Chọn Gia hạn 1 tháng hoặc Sửa hạn tại gói đã cấp.");
    return grant;
  });
}

export async function managePortalGrant(input: {
  action: "UPDATE" | "RENEW" | "REVOKE";
  grantId: string;
  customerId: string;
  expectedExpiresAt: string;
  expiresAt?: string;
}, actorId?: string) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(input.grantId) || !uuid.test(input.customerId) || !Number.isFinite(Date.parse(input.expectedExpiresAt)))
    throw new PortalInputError("Gói hoặc khách chưa hợp lệ. Tải lại danh sách để kiểm tra.");
  if (input.action === "UPDATE") {
    const error = portalExpiryError(input.expiresAt ?? "");
    if (error) throw new PortalInputError(error);
  }
  return withTransaction(async tx => {
    const [owner] = await tx<{ account_id: string }[]>`select account_id from private.otp_access_grants where id=${input.grantId} and customer_id=${input.customerId}`;
    if (!owner) throw new PortalInputError("Không tìm thấy gói của khách này. Tải lại danh sách để kiểm tra.");
    // Match the sheet/assignment lock order so capacity checks stay serialized.
    const [account] = await tx<{ status: string; max_users: number }[]>`select status,max_users from otp.accounts where id=${owner.account_id} for update`;
    const [customer] = await tx<{ is_active: boolean; approval_status: string }[]>`select is_active,approval_status from private.customers where id=${input.customerId} for update`;
    const [grant] = await tx<{ status: string; assigned_at: string; expires_at: string }[]>`select status,assigned_at::text,expires_at::text from private.otp_access_grants where id=${input.grantId} and customer_id=${input.customerId} and account_id=${owner.account_id} for update`;
    if (!grant || grant.status !== "ACTIVE" || Date.parse(grant.expires_at) !== Date.parse(input.expectedExpiresAt))
      throw new PortalInputError("Gói đã thay đổi hoặc bị xóa ở nơi khác. Tải lại danh sách trước khi thao tác tiếp.");
    const now = Date.now();
    const expiresAt = input.action === "RENEW" ? portalRenewalExpiry(grant.expires_at, now)
      : input.action === "UPDATE" ? new Date(input.expiresAt!).toISOString() : grant.expires_at;
    let assignedAt = grant.assigned_at;
    if (input.action !== "REVOKE") {
      if (!account || account.status !== "ACTIVE") throw new PortalInputError("Acc đang tạm dừng hoặc không còn tồn tại. Mở lại acc trước khi gia hạn.");
      if (!customer?.is_active || customer.approval_status !== "APPROVED") throw new PortalInputError("Khách chưa được duyệt hoặc đang bị khóa.");
      if (Date.parse(expiresAt) <= Date.parse(grant.assigned_at)) throw new PortalInputError("Hạn mới phải sau ngày bắt đầu của gói.");
      const [usage] = await tx<{ count: number }[]>`select count(*)::int as count from private.otp_access_grants where account_id=${owner.account_id} and id<>${input.grantId} and status='ACTIVE' and expires_at>now()`;
      if (Number(usage.count) >= account.max_users) throw new PortalInputError("Acc đã đủ số khách được cấp quyền. Kiểm tra sức chứa trước khi gia hạn.");
      if (input.action === "RENEW" && Date.parse(grant.expires_at) <= now) {
        assignedAt = new Date(now).toISOString();
        await tx`update private.otp_access_grants set expires_at=${expiresAt},assigned_at=${assignedAt} where id=${input.grantId} and customer_id=${input.customerId}`;
      } else {
        await tx`update private.otp_access_grants set expires_at=${expiresAt} where id=${input.grantId} and customer_id=${input.customerId}`;
      }
    } else {
      await tx`update private.otp_access_grants set status='REVOKED',revoked_at=now() where id=${input.grantId} and customer_id=${input.customerId}`;
    }
    await writeAuditLog({ eventType: `ADMIN_OTP_GRANT_${input.action}`, actorType: "ADMIN", actorId, outcome: "SUCCESS", sql: tx,
      metadata: { grantId: input.grantId, customerId: input.customerId, accountId: owner.account_id,
        before: { status: grant.status, assignedAt: grant.assigned_at, expiresAt: grant.expires_at },
        after: { status: input.action === "REVOKE" ? "REVOKED" : "ACTIVE", assignedAt, expiresAt } } });
    return { id: input.grantId, expiresAt };
  });
}

export async function recordPortalEvent(
  customerId: string,
  sessionId: string,
  type: "WEB_LOGOUT" | "OTP_REQUEST",
  outcome: "SUCCESS" | "DENIED" | "ERROR",
  accountId: string | null = null,
  reason: string | null = null,
  requireActiveGrant = false,
) {
  // The join guarantees the supplied session belongs to this authenticated customer.
  const rows =
    await database()`insert into private.otp_access_events(customer_id,session_id,account_id,event_type,outcome,reason)
    select s.customer_id,s.id,${accountId},${type},${outcome},${reason}
    from private.customer_sessions s join private.otp_session_details d on d.session_id=s.id
    where s.id=${sessionId} and s.customer_id=${customerId}
      and (${!requireActiveGrant} or (s.revoked_at is null and s.expires_at>now() and s.absolute_expires_at>now()
        and exists(select 1 from private.otp_access_grants g join private.customers c on c.id=g.customer_id
          join otp.accounts a on a.id=g.account_id
          where g.customer_id=s.customer_id and g.account_id=${accountId} and g.status='ACTIVE' and g.assigned_at<=now() and g.expires_at>now()
            and c.is_active=true and c.approval_status='APPROVED' and a.status='ACTIVE')))
    returning id`;
  return rows.length === 1;
}

export async function requestPortalOtp(
  customerId: string,
  sessionId: string,
  rawEmail: unknown,
) {
  const denied = async (reason: string, accountId: string | null = null) => {
    await recordPortalEvent(
      customerId,
      sessionId,
      "OTP_REQUEST",
      "DENIED",
      accountId,
      reason,
    );
    return {
      ok: false as const,
      status: 403,
      error: reason,
      message:
        "Bạn chưa được cấp quyền, gói đã hết hạn hoặc acc đang tạm dừng. Vui lòng liên hệ shop.",
    };
  };
  if (
    typeof rawEmail !== "string" ||
    rawEmail.length > 255 ||
    !rawEmail.includes("@")
  ) {
    return {
      ok: false as const,
      status: 400,
      error: "INVALID_INPUT",
      message: "Chọn acc bạn được cấp.",
    };
  }
  // Date, ownership, account, approval and session are checked on the server for
  // EVERY request, including a browser that stayed signed in across expiration.
  const [account] = await database()<
    {
      id: string;
      totp_secret_ciphertext: Buffer;
      totp_secret_iv: Buffer;
      totp_secret_auth_tag: Buffer;
      totp_key_version: number;
      totp_algorithm: string;
      totp_digits: number;
      totp_period: number;
      access_until: Date;
      allowed: boolean;
      reason: string;
    }[]
  >`select a.id,a.totp_secret_ciphertext,a.totp_secret_iv,a.totp_secret_auth_tag,a.totp_key_version,
      a.totp_algorithm,a.totp_digits,a.totp_period,
      least(g.expires_at,s.expires_at,s.absolute_expires_at) as access_until,
      (a.status='ACTIVE' and c.approval_status='APPROVED' and c.is_active=true
       and g.status='ACTIVE' and g.assigned_at<=now() and g.expires_at>now() and s.revoked_at is null
       and s.expires_at>now() and s.absolute_expires_at>now()) as allowed,
      case when g.status<>'ACTIVE' then 'GRANT_REVOKED' when g.assigned_at>now() then 'GRANT_NOT_STARTED' when g.expires_at<=now() then 'GRANT_EXPIRED'
       when a.status<>'ACTIVE' then 'ACCOUNT_DISABLED' else 'SESSION_INACTIVE' end as reason
    from otp.accounts a join private.otp_access_grants g on g.account_id=a.id
    join private.customers c on c.id=g.customer_id
    join private.customer_sessions s on s.customer_id=c.id
    join private.otp_session_details d on d.session_id=s.id
    where a.normalized_email=${rawEmail.trim().toLowerCase()}
      and c.id=${customerId} and s.id=${sessionId}
    limit 1`;
  if (!account) return denied("NO_ACTIVE_GRANT");
  if (!account.allowed) return denied(account.reason, account.id);
  const limit = await checkOtpRateLimits(customerId, account.id);
  if (!limit.allowed) {
    await recordPortalEvent(
      customerId,
      sessionId,
      "OTP_REQUEST",
      "DENIED",
      account.id,
      "RATE_LIMITED",
    );
    return {
      ok: false as const,
      status: 429,
      error: "RATE_LIMITED",
      message: limit.reason ?? "Bạn đang lấy mã quá nhanh.",
      retryAfter: 20,
    };
  }
  let generated: { code: string; secondsRemaining: number };
  let validUntil: string;
  let nextCode: string | null = null;
  try {
    const secret = decryptTotpSecret({
      ciphertext: account.totp_secret_ciphertext,
      iv: account.totp_secret_iv,
      authTag: account.totp_secret_auth_tag,
      keyVersion: account.totp_key_version,
    });
    const timestamp = Date.now();
    const period = account.totp_period || 30;
    generated = generateTotpCode(secret, {
      algorithm: account.totp_algorithm,
      digits: account.totp_digits,
      period,
      timestamp,
    });
    const windowEnd = (Math.floor(timestamp / (period * 1000)) + 1) * period * 1000;
    validUntil = new Date(windowEnd).toISOString();
    // The next window's code lets the page switch codes without another request.
    // Only sent when access still covers that whole window.
    if (new Date(account.access_until).getTime() >= windowEnd + period * 1000) {
      nextCode = generateTotpCode(secret, {
        algorithm: account.totp_algorithm,
        digits: account.totp_digits,
        period,
        timestamp: windowEnd,
      }).code;
    }
  } catch {
    await recordPortalEvent(
      customerId,
      sessionId,
      "OTP_REQUEST",
      "ERROR",
      account.id,
      "SECRET_UNAVAILABLE",
    );
    return {
      ok: false as const,
      status: 503,
      error: "SERVICE_UNAVAILABLE",
      message: "Acc chưa sẵn sàng cấp mã. Vui lòng liên hệ shop.",
    };
  }
  // An audit failure fails closed; no OTP is returned without a durable record.
  const recorded = await recordPortalEvent(
    customerId,
    sessionId,
    "OTP_REQUEST",
    "SUCCESS",
    account.id,
    null,
    true,
  );
  if (!recorded) return denied("GRANT_CHANGED", account.id);
  return { ok: true as const, ...generated, validUntil, nextCode, period: account.totp_period || 30 };
}

export async function getPortalAdminData(params: {
  query?: string;
  customerId?: string;
  accountEmail?: string;
  from?: string;
  to?: string;
  page?: number;
}) {
  const sql = database();
  const query = params.query?.trim().slice(0, 120) || "";
  const search = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const customerId = /^[0-9a-f-]{36}$/i.test(params.customerId || "")
    ? params.customerId!
    : null;
  const accountEmail = params.accountEmail?.trim().toLowerCase() || null;
  const page = Math.min(10000, Math.max(1, Math.floor(params.page || 1)));
  const offset = (page - 1) * 50;
  const start =
    params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from)
      ? new Date(`${params.from}T00:00:00+07:00`)
      : null;
  const end =
    params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to)
      ? new Date(`${params.to}T23:59:59.999+07:00`)
      : null;
  if (
    (start && !Number.isFinite(start.getTime())) ||
    (end && !Number.isFinite(end.getTime()))
  )
    throw new PortalInputError("Khoảng ngày không hợp lệ.");
  const customers = await sql<
    PortalCustomer[]
  >`select id,name,email,phone,approval_status,is_active from private.customers
    where password_hash is not null and (${query}='' or name ilike ${search} or email ilike ${search} or phone ilike ${search})
      and (${customerId}::uuid is null or id=${customerId})
    order by created_at desc,id limit 51 offset ${offset}`;
  const grants = await sql<
    PortalGrant[]
  >`select g.id,g.customer_id,g.account_id,a.email,a.label,g.status,a.status as account_status,
      g.assigned_at::text,g.expires_at::text,c.name as customer_name,coalesce(c.phone,c.email) as customer_contact
    from private.otp_access_grants g join otp.accounts a on a.id=g.account_id join private.customers c on c.id=g.customer_id
    where (${customerId}::uuid is null or g.customer_id=${customerId}) and (${accountEmail}::text is null or a.normalized_email=${accountEmail})
      and (${query}='' or c.name ilike ${search} or c.email ilike ${search} or c.phone ilike ${search} or a.email ilike ${search})
    order by g.expires_at desc limit 51 offset ${offset}`;
  const events = await sql<
    PortalEvent[]
  >`select e.id::text,e.customer_id,c.name as customer_name,c.email as customer_email,c.phone,
      a.email as account_email,d.device_id,e.session_id,d.browser,d.os,d.device_type,b.label as device_label,
      e.event_type,e.outcome,e.reason,e.occurred_at::text,s.created_at::text as web_login_at,s.last_seen_at::text,s.revoked_at::text
    from private.otp_access_events e join private.customers c on c.id=e.customer_id
    join private.otp_session_details d on d.session_id=e.session_id join private.otp_browser_devices b on b.id=d.device_id
    join private.customer_sessions s on s.id=e.session_id left join otp.accounts a on a.id=e.account_id
    where (${customerId}::uuid is null or e.customer_id=${customerId}) and (${accountEmail}::text is null or a.normalized_email=${accountEmail})
      and (${query}='' or c.name ilike ${search} or c.email ilike ${search} or c.phone ilike ${search} or a.email ilike ${search})
      and (${start?.toISOString() ?? null}::timestamptz is null or e.occurred_at>=${start?.toISOString() ?? null})
      and (${end?.toISOString() ?? null}::timestamptz is null or e.occurred_at<=${end?.toISOString() ?? null})
    order by e.occurred_at desc,e.id desc limit 51 offset ${offset}`;
  return {
    customers: customers.slice(0, 50),
    grants: grants.slice(0, 50),
    events: events.slice(0, 50),
    page,
    hasMore: customers.length > 50 || grants.length > 50 || events.length > 50,
  };
}
