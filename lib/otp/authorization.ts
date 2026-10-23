import "server-only";
import { database, withDatabaseReadRetry } from "@/lib/database";
import { decryptTotpSecret, privacyHash } from "@/lib/security/crypto";
import { validateCustomerDeviceToken } from "@/lib/otp/device-service";
import { generateTotpCode } from "@/lib/otp/totp-service";
import { checkOtpRateLimits, checkPublicOtpRateLimits } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { appLogger } from "@/lib/security/logger";

export type OtpRequestOutcome =
  | "SUCCESS"
  | "DENIED_NO_GRANT"
  | "DENIED_DEVICE"
  | "RATE_LIMITED"
  | "ACCOUNT_DISABLED"
  | "CUSTOMER_DISABLED"
  | "SECRET_ERROR";

export type OtpRequestResult =
  | { ok: true; code: string; secondsRemaining: number }
  | { ok: false; error: OtpRequestOutcome; message: string };

export async function requestOtpForAccount(input: {
  customerId: string;
  accountId: string;
  rawDeviceToken?: string | null;
  context: {
    ip?: string | null;
    userAgent?: string | null;
  };
}): Promise<OtpRequestResult> {
  const sql = database();
  let deviceId: string | null = null;

  const recordRequest = async (outcome: OtpRequestOutcome, secondsRemaining?: number) => {
    try {
      const [acc] = await sql<{ id: string }[]>`
        select id from otp.accounts where id = ${input.accountId} limit 1
      `;
      const recordedAccountId = acc ? acc.id : null;

      await sql`
        insert into otp.otp_requests (
          customer_id, account_id, device_id, requested_at, result, seconds_remaining, ip_hash, user_agent
        ) values (
          ${input.customerId},
          ${recordedAccountId},
          ${deviceId},
          now(),
          ${outcome},
          ${secondsRemaining ?? null},
          ${privacyHash(input.context.ip)},
          ${input.context.userAgent?.slice(0, 500) || null}
        )
      `;

      await writeAuditLog({
        eventType: "OTP_REQUEST",
        actorType: "CUSTOMER",
        actorId: input.customerId,
        outcome: outcome === "SUCCESS" ? "SUCCESS" : "DENIED",
        ip: input.context.ip,
        userAgent: input.context.userAgent,
        metadata: {
          accountId: input.accountId,
          result: outcome,
        },
      });

      appLogger.otpRequestResult({
        customerId: input.customerId,
        accountId: input.accountId,
        outcome,
        ip: input.context.ip,
      });
    } catch (logErr) {
      console.error("[audit/otp_requests] Logging failed:", logErr);
    }
  };

  // 1. Check customer status
  const [customer] = await sql<{ id: string; status: string }[]>`
    select id, status from otp.customers where id = ${input.customerId} limit 1
  `;

  if (!customer || customer.status !== "ACTIVE") {
    await recordRequest("CUSTOMER_DISABLED");
    return {
      ok: false,
      error: "CUSTOMER_DISABLED",
      message: "Tài khoản khách hàng không tồn tại hoặc đã bị tạm ngưng/vô hiệu hóa",
    };
  }

  // 2. Validate device credential (from HttpOnly cookie)
  const deviceCheck = await validateCustomerDeviceToken(input.customerId, input.rawDeviceToken);
  if (!deviceCheck.valid || !deviceCheck.deviceId) {
    await recordRequest("DENIED_DEVICE");
    return {
      ok: false,
      error: "DENIED_DEVICE",
      message: "Thiết bị không hợp lệ hoặc đã bị thu hồi quyền truy cập",
    };
  }
  deviceId = deviceCheck.deviceId;

  // 3. Verify grant (authorization check: Customer has ACTIVE, unexpired grant for this account)
  const [grant] = await sql<{ id: string; status: string; expires_at: Date | null }[]>`
    select id, status, expires_at
    from otp.account_grants
    where customer_id = ${input.customerId}
      and account_id = ${input.accountId}
    limit 1
  `;

  if (!grant || grant.status !== "ACTIVE" || (grant.expires_at && new Date(grant.expires_at) <= new Date())) {
    await recordRequest("DENIED_NO_GRANT");
    return {
      ok: false,
      error: "DENIED_NO_GRANT",
      message: "Bạn không có quyền truy cập hoặc quyền đã hết hạn cho tài khoản này",
    };
  }

  // 4. Verify account status & retrieve encrypted secret
  const [account] = await withDatabaseReadRetry((readSql) => readSql<{
    id: string;
    status: string;
    totp_secret_ciphertext: Buffer;
    totp_secret_iv: Buffer;
    totp_secret_auth_tag: Buffer;
    totp_key_version: number;
    totp_algorithm: string;
    totp_digits: number;
    totp_period: number;
  }[]>`
    select
      id, status,
      totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_key_version,
      totp_algorithm, totp_digits, totp_period
    from otp.accounts
    where id = ${input.accountId}
    limit 1
  `);

  if (!account || account.status !== "ACTIVE") {
    await recordRequest("ACCOUNT_DISABLED");
    return {
      ok: false,
      error: "ACCOUNT_DISABLED",
      message: "Tài khoản này hiện không ở trạng thái hoạt động",
    };
  }

  // 5. Check rate limits
  const rateLimitCheck = await checkOtpRateLimits(input.customerId, input.accountId);
  if (!rateLimitCheck.allowed) {
    await recordRequest("RATE_LIMITED");
    return {
      ok: false,
      error: "RATE_LIMITED",
      message: rateLimitCheck.reason || "Yêu cầu OTP quá nhanh. Vui lòng thử lại sau.",
    };
  }

  // 6. Decrypt TOTP secret server-side
  let secretBase32: string;
  try {
    secretBase32 = decryptTotpSecret({
      ciphertext: account.totp_secret_ciphertext,
      iv: account.totp_secret_iv,
      authTag: account.totp_secret_auth_tag,
      keyVersion: account.totp_key_version,
    });
  } catch (err) {
    console.error(`[decrypt error] Account ${account.id}: ${err instanceof Error ? err.message : "Decryption failed"}`);
    await recordRequest("SECRET_ERROR");
    return {
      ok: false,
      error: "SECRET_ERROR",
      message: "Không thể giải mã khóa bảo mật của tài khoản",
    };
  }

  // 7. Generate OTP
  const generated = generateTotpCode(secretBase32, {
    algorithm: account.totp_algorithm,
    digits: account.totp_digits,
    period: account.totp_period,
  });

  // 8. Log success
  await recordRequest("SUCCESS", generated.secondsRemaining);

  return {
    ok: true,
    code: generated.code,
    secondsRemaining: generated.secondsRemaining,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type PublicOtpResult =
  | { ok: true; code: string; secondsRemaining: number }
  | { ok: false; error: string; message: string; status: number; retryAfter?: number };

export async function requestPublicOtp(input: {
  rawEmail: unknown;
  context: {
    ip: string;
    userAgent?: string | null;
  };
}): Promise<PublicOtpResult> {
  // 1. Validate raw input
  if (typeof input.rawEmail !== "string") {
    return {
      ok: false,
      error: "INVALID_INPUT",
      message: "Vui lòng nhập địa chỉ email hợp lệ.",
      status: 400,
    };
  }

  const rawTrimmed = input.rawEmail.trim();
  if (!rawTrimmed || !rawTrimmed.includes("@") || rawTrimmed.length > 255) {
    return {
      ok: false,
      error: "INVALID_INPUT",
      message: "Địa chỉ email không đúng định dạng.",
      status: 400,
    };
  }

  // 2. Normalize email
  const normalizedEmail = normalizeEmail(rawTrimmed);

  // 3. Rate limiting (IP limit, Cooldown per email, Hourly limit per email)
  const rateLimitCheck = await checkPublicOtpRateLimits({
    ip: input.context.ip,
    normalizedEmail,
  });

  if (!rateLimitCheck.allowed) {
    await writeAuditLog({
      eventType: "PUBLIC_OTP_RATE_LIMITED",
      actorType: "ANONYMOUS",
      outcome: "DENIED",
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      metadata: {
        email: normalizedEmail,
        rateLimitType: rateLimitCheck.type,
      },
    });

    appLogger.otpRequestResult({
      customerId: "ANONYMOUS",
      accountId: normalizedEmail,
      outcome: "RATE_LIMITED",
      ip: input.context.ip,
    });

    return {
      ok: false,
      error: "RATE_LIMITED",
      message: rateLimitCheck.reason || "Yêu cầu quá nhanh, vui lòng thử lại sau.",
      retryAfter: rateLimitCheck.retryAfter,
      status: 429,
    };
  }

  // Helper for generic rejection (account enumeration protection)
  const genericFailure = async (
    internalReason: string
  ): Promise<{ ok: false; error: string; message: string; status: number }> => {
    await writeAuditLog({
      eventType: "PUBLIC_OTP_REJECTED",
      actorType: "ANONYMOUS",
      outcome: "DENIED",
      ip: input.context.ip,
      userAgent: input.context.userAgent,
      metadata: {
        email: normalizedEmail,
        reason: internalReason,
      },
    });

    appLogger.otpRequestResult({
      customerId: "ANONYMOUS",
      accountId: normalizedEmail,
      outcome: internalReason,
      ip: input.context.ip,
    });

    return {
      ok: false,
      error: "LOOKUP_FAILED",
      message: "Không thể lấy mã cho tài khoản này.",
      status: 400,
    };
  };

  // 4. Lookup account in database using indexed normalized_email
  const [account] = await withDatabaseReadRetry((readSql) => readSql<{
    id: string;
    email: string;
    status: string;
    totp_secret_ciphertext: Buffer | null;
    totp_secret_iv: Buffer | null;
    totp_secret_auth_tag: Buffer | null;
    totp_key_version: number | null;
    totp_algorithm: string;
    totp_digits: number;
    totp_period: number;
  }[]>`
    select
      id, email, status,
      totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_key_version,
      totp_algorithm, totp_digits, totp_period
    from otp.accounts
    where normalized_email = ${normalizedEmail}
    limit 1
  `);

  // 5. Account validation: must exist, be ACTIVE, and have TOTP secret configured
  if (!account) {
    return await genericFailure("ACCOUNT_NOT_FOUND");
  }

  if (account.status === "DISABLED") {
    return await genericFailure("ACCOUNT_DISABLED");
  }

  if (account.status === "DEAD") {
    return await genericFailure("ACCOUNT_DEAD");
  }

  if (
    !account.totp_secret_ciphertext ||
    account.totp_secret_ciphertext.length === 0 ||
    !account.totp_secret_iv ||
    account.totp_secret_iv.length === 0 ||
    !account.totp_secret_auth_tag ||
    account.totp_secret_auth_tag.length === 0
  ) {
    return await genericFailure("MISSING_TOTP_SECRET");
  }

  // 6. Decrypt secret server-side
  let secretBase32: string;
  try {
    secretBase32 = decryptTotpSecret({
      ciphertext: account.totp_secret_ciphertext,
      iv: account.totp_secret_iv,
      authTag: account.totp_secret_auth_tag,
      keyVersion: account.totp_key_version ?? 1,
    });
  } catch {
    return await genericFailure("SECRET_DECRYPTION_ERROR");
  }

  // 7. Generate TOTP code
  let generated;
  try {
    generated = generateTotpCode(secretBase32, {
      algorithm: account.totp_algorithm,
      digits: account.totp_digits,
      period: account.totp_period,
    });
  } catch {
    return await genericFailure("TOTP_GENERATION_ERROR");
  }

  // 8. Log success (never log code or secret!)
  await writeAuditLog({
    eventType: "PUBLIC_OTP_SUCCESS",
    actorType: "ANONYMOUS",
    actorId: account.id,
    outcome: "SUCCESS",
    ip: input.context.ip,
    userAgent: input.context.userAgent,
    metadata: {
      email: normalizedEmail,
      accountId: account.id,
    },
  });

  appLogger.otpRequestResult({
    customerId: "ANONYMOUS",
    accountId: account.id,
    outcome: "SUCCESS",
    ip: input.context.ip,
  });

  return {
    ok: true,
    code: generated.code,
    secondsRemaining: generated.secondsRemaining,
  };
}
