import "server-only";
import { createHash } from "node:crypto";
import { database } from "@/lib/database";

function subjectHash(subject: string) {
  return createHash("sha256").update(subject.toLowerCase()).digest("hex");
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfter?: number;
};

export function rateLimitDecision(
  attempts: number,
  blocked: boolean,
  limit: number,
  retryAfter?: number,
): RateLimitResult {
  return {
    allowed: !blocked && attempts <= limit,
    remaining: Math.max(0, limit - attempts),
    ...(retryAfter !== undefined ? { retryAfter } : {}),
  };
}

export async function consumeRateLimit(input: {
  scope: string;
  subject: string;
  limit: number;
  windowSeconds: number;
  blockSeconds?: number;
}): Promise<RateLimitResult> {
  const sql = database();
  const blockDuration = input.blockSeconds ?? input.windowSeconds;

  const [row] = await sql<{
    attempts: number;
    blocked: boolean;
    retry_after: number;
  }[]>`
    insert into private.rate_limits (
      scope, subject_hash, window_started_at, attempts, blocked_until
    ) values (
      ${input.scope},
      ${subjectHash(input.subject)},
      now(),
      1,
      case when 1 > ${input.limit} then now() + (${blockDuration} * interval '1 second') else null end
    )
    on conflict (scope, subject_hash) do update set
      window_started_at = case
        when private.rate_limits.window_started_at < now() - (${input.windowSeconds} * interval '1 second')
          then now()
        else private.rate_limits.window_started_at
      end,
      attempts = case
        when private.rate_limits.window_started_at < now() - (${input.windowSeconds} * interval '1 second')
          then 1
        else private.rate_limits.attempts + 1
      end,
      blocked_until = case
        when private.rate_limits.window_started_at < now() - (${input.windowSeconds} * interval '1 second')
          then case when 1 > ${input.limit} then now() + (${blockDuration} * interval '1 second') else null end
        when private.rate_limits.blocked_until > now()
          then private.rate_limits.blocked_until
        when private.rate_limits.attempts + 1 > ${input.limit}
          then now() + (${blockDuration} * interval '1 second')
        else null
      end
    returning
      attempts,
      coalesce(blocked_until > now(), false) as blocked,
      greatest(0, ceil(extract(epoch from (blocked_until - now()))))::int as retry_after
  `;

  return rateLimitDecision(row.attempts, row.blocked, input.limit, Number(row.retry_after || 0));
}

export async function checkOtpRateLimits(customerId: string, accountId: string): Promise<{
  allowed: boolean;
  reason?: string;
}> {
  const cooldownSeconds = Number(process.env.OTP_REQUEST_COOLDOWN_SECONDS || "20");
  const requestsPerAccountHour = Number(process.env.OTP_REQUESTS_PER_CUSTOMER_ACCOUNT_HOUR || "10");
  const requestsPerCustomerHour = Number(process.env.OTP_REQUESTS_PER_CUSTOMER_HOUR || "50");

  if (cooldownSeconds > 0) {
    const cooldown = await consumeRateLimit({
      scope: "otp_cooldown",
      subject: `${customerId}:${accountId}`,
      limit: 1,
      windowSeconds: cooldownSeconds,
      blockSeconds: cooldownSeconds,
    });
    if (!cooldown.allowed) {
      return { allowed: false, reason: `Vui lòng đợi ${cooldownSeconds}s giữa 2 lần lấy mã.` };
    }
  }

  const accountLimit = await consumeRateLimit({
    scope: "otp_customer_account_hour",
    subject: `${customerId}:${accountId}`,
    limit: requestsPerAccountHour,
    windowSeconds: 3600,
  });
  if (!accountLimit.allowed) {
    return { allowed: false, reason: "Đã vượt quá giới hạn lấy OTP cho tài khoản này trong 1 giờ." };
  }

  const customerLimit = await consumeRateLimit({
    scope: "otp_customer_hour",
    subject: customerId,
    limit: requestsPerCustomerHour,
    windowSeconds: 3600,
  });
  if (!customerLimit.allowed) {
    return { allowed: false, reason: "Đã vượt quá giới hạn lấy OTP của bạn trong 1 giờ." };
  }

  return { allowed: true };
}

export async function checkPublicOtpRateLimits(input: {
  ip: string;
  normalizedEmail: string;
}): Promise<{
  allowed: boolean;
  reason?: string;
  type?: "COOLDOWN" | "EMAIL_LIMIT" | "IP_LIMIT";
  retryAfter?: number;
}> {
  const ipHourLimit = Number(process.env.OTP_LOOKUPS_PER_IP_HOUR || "60");
  const cooldownSeconds = Math.min(5, Math.max(1, Number(process.env.OTP_LOOKUP_COOLDOWN_SECONDS || "5")));
  const emailHourLimit = Number(process.env.OTP_LOOKUPS_PER_EMAIL_HOUR || process.env.OTP_REQUESTS_PER_CUSTOMER_ACCOUNT_HOUR || "15");

  // 1. IP rate limit
  const ipLimit = await consumeRateLimit({
    scope: "public_otp_ip_hour",
    subject: input.ip,
    limit: ipHourLimit,
    windowSeconds: 3600,
    blockSeconds: 3600,
  });
  if (!ipLimit.allowed) {
    return {
      allowed: false,
      reason: "IP của bạn đã vượt quá giới hạn yêu cầu OTP trong 1 giờ. Vui lòng thử lại sau.",
      type: "IP_LIMIT",
      retryAfter: ipLimit.retryAfter || 3600,
    };
  }

  // 2. Cooldown per account email
  if (cooldownSeconds > 0) {
    const cooldown = await consumeRateLimit({
      scope: "public_otp_cooldown",
      subject: input.normalizedEmail,
      limit: 1,
      windowSeconds: cooldownSeconds,
      blockSeconds: cooldownSeconds,
    });
    if (!cooldown.allowed) {
      const waitSec = cooldown.retryAfter || cooldownSeconds;
      return {
        allowed: false,
        reason: `Vui lòng đợi ${waitSec} giây trước khi yêu cầu mã tiếp theo cho tài khoản này.`,
        type: "COOLDOWN",
        retryAfter: waitSec,
      };
    }
  }

  // 3. Hourly limit per account email
  const emailLimit = await consumeRateLimit({
    scope: "public_otp_email_hour",
    subject: input.normalizedEmail,
    limit: emailHourLimit,
    windowSeconds: 3600,
    blockSeconds: 3600,
  });
  if (!emailLimit.allowed) {
    return {
      allowed: false,
      reason: "Tài khoản này đã vượt quá giới hạn yêu cầu OTP trong 1 giờ. Vui lòng thử lại sau.",
      type: "EMAIL_LIMIT",
      retryAfter: emailLimit.retryAfter || 3600,
    };
  }

  return { allowed: true };
}
