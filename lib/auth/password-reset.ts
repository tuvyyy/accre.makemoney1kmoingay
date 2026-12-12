import "server-only";
import { randomInt } from "node:crypto";
import { database, withTransaction } from "@/lib/database";
import { hashToken, randomToken, safeEqual } from "@/lib/security/crypto";
import { hashPassword, validatePassword } from "@/lib/security/password";
import { normalizePhone, otpPortalEnabled } from "@/lib/otp/portal-policy";
import { PortalInputError } from "@/lib/otp/portal-service";
import { hasCustomerApprovalSchema } from "./customer-approval-schema";
import { normalizeRegistrationEmail, usableCustomerEmail } from "./registration-email-policy";
import { sendPasswordResetEmail } from "./registration-email-delivery";
import { PASSWORD_RESET_MAX_ATTEMPTS, PASSWORD_RESET_TTL_SECONDS } from "./password-reset-policy";

type ResetCustomerRow = {
  id: string;
  email: string | null;
  is_active: boolean;
  approval_status: string;
};

async function findCustomerForReset(identifier: string): Promise<ResetCustomerRow | null> {
  const email = normalizeRegistrationEmail(identifier);
  const phone = otpPortalEnabled() ? normalizePhone(identifier) : null;
  if (!email && !phone) return null;
  const hasApproval = await hasCustomerApprovalSchema();
  if (email) {
    const [row] = hasApproval
      ? await database()<ResetCustomerRow[]>`
          select id, email, is_active, approval_status
          from private.customers
          where lower(email) = lower(${email})
          limit 1`
      : await database()<ResetCustomerRow[]>`
          select id, email, is_active,
            case when is_active then 'APPROVED' else 'PENDING' end::text as approval_status
          from private.customers
          where lower(email) = lower(${email})
          limit 1`;
    return row ?? null;
  }
  const [row] = hasApproval
    ? await database()<ResetCustomerRow[]>`
        select id, email, is_active, approval_status
        from private.customers
        where phone = ${phone!} or contact = ${phone!}
        limit 1`
    : await database()<ResetCustomerRow[]>`
        select id, email, is_active,
          case when is_active then 'APPROVED' else 'PENDING' end::text as approval_status
        from private.customers
        where contact = ${phone!}
        limit 1`;
  return row ?? null;
}

export type PasswordResetSkipReason = "NO_CUSTOMER" | "NO_USABLE_EMAIL" | "INACTIVE" | "REJECTED";

/**
 * Sends a reset code to the account's email. Phone-only accounts (no usable email) may
 * pass `recoveryEmail`: the code goes there and the email is linked to the account once
 * the reset completes. An existing email is never replaced this way.
 */
export async function issuePasswordResetEmail(identifier: string, previousToken: string, recoveryEmail = ""): Promise<{
  token: string | null;
  customerId: string | null;
  skipped?: PasswordResetSkipReason;
  linksEmail?: boolean;
}> {
  const customer = await findCustomerForReset(identifier);
  const accountEmail = customer ? usableCustomerEmail(customer.email) : null;
  const byPhone = !normalizeRegistrationEmail(identifier);
  let email = accountEmail;
  if (customer && !accountEmail && byPhone && recoveryEmail.trim()
    && customer.is_active && customer.approval_status !== "REJECTED") {
    email = usableCustomerEmail(recoveryEmail);
    if (!email) throw new PortalInputError("Nhập email hợp lệ để nhận mã khôi phục.");
    const [taken] = await database()<{ id: string }[]>`
      select id from private.customers where lower(email) = lower(${email}) and id <> ${customer.id} limit 1`;
    if (taken) throw new PortalInputError("Email này đã thuộc tài khoản khác. Dùng email khác hoặc đăng nhập bằng email đó.");
  }
  // Skipped accounts are reported back so the form can tell the customer why no code was sent.
  if (!customer || !email || !customer.is_active || customer.approval_status === "REJECTED") {
    const skipped: PasswordResetSkipReason = !customer ? "NO_CUSTOMER" : !email ? "NO_USABLE_EMAIL"
      : !customer.is_active ? "INACTIVE" : "REJECTED";
    console.warn("Password reset email skipped", {
      reason: skipped,
      lookup: normalizeRegistrationEmail(identifier) ? "EMAIL" : "PHONE",
    });
    return { token: null, customerId: null, skipped };
  }
  const token = randomToken();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const tokenHash = hashToken(token);
  await database()`delete from private.password_reset_challenges where expires_at < now() - interval '1 day'`;
  await database()`
    insert into private.password_reset_challenges (token_hash, customer_id, email, code_hash, expires_at)
    values (${tokenHash}, ${customer.id}, ${email}, ${hashToken(`${token}:${code}`)}, now() + ${PASSWORD_RESET_TTL_SECONDS} * interval '1 second')`;
  try {
    await sendPasswordResetEmail(email, code, tokenHash);
    await withTransaction(async tx => {
      await tx`update private.password_reset_challenges set sent_at = now() where token_hash = ${tokenHash}`;
      if (previousToken) {
        await tx`
          update private.password_reset_challenges
          set consumed_at = now()
          where token_hash = ${hashToken(previousToken)} and consumed_at is null`;
      }
    });
  } catch (error) {
    await database()`delete from private.password_reset_challenges where token_hash = ${tokenHash}`;
    throw error;
  }
  return { token, customerId: customer.id, linksEmail: !accountEmail };
}

type ResetTx = Parameters<Parameters<typeof withTransaction>[0]>[0];

// Validates the emailed code inside a transaction. A wrong code costs one attempt;
// the caller must return (not throw) the error so the attempt is committed.
async function checkResetChallenge(tx: ResetTx, token: string, code: string):
  Promise<{ customer_id: string; email: string } | { error: string }> {
  const tokenHash = hashToken(token);
  const [challenge] = await tx<{
    customer_id: string;
    email: string;
    code_hash: string;
    attempts: number;
    usable: boolean;
  }[]>`
    select customer_id, email, code_hash, attempts,
      (expires_at > now() and sent_at is not null and consumed_at is null) as usable
    from private.password_reset_challenges
    where token_hash = ${tokenHash}
    for update`;
  if (!challenge?.usable || challenge.attempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
    return { error: "Mã đã hết hạn hoặc không còn hiệu lực. Vui lòng gửi lại mã." };
  }
  if (!safeEqual(hashToken(`${token}:${code}`), challenge.code_hash)) {
    await tx`
      update private.password_reset_challenges
      set attempts = attempts + 1
      where token_hash = ${tokenHash}`;
    return { error: "Mã xác thực chưa đúng. Vui lòng kiểm tra lại email." };
  }
  return { customer_id: challenge.customer_id, email: challenge.email };
}

/** Checks the emailed code without consuming it, so the form can unlock the password step. */
export async function verifyPasswordResetCode(input: { code: string; token: string }): Promise<void> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(input.token) || !/^\d{6}$/.test(input.code)) {
    throw new PortalInputError("Nhập mã xác thực gồm 6 chữ số đã gửi tới email.");
  }
  const result = await withTransaction(tx => checkResetChallenge(tx, input.token, input.code));
  if ("error" in result) throw new PortalInputError(result.error);
}

export async function completePasswordReset(input: {
  code: string;
  newPassword: string;
  token: string;
}): Promise<{ customerId: string; linkedEmail: boolean }> {
  if (!validatePassword(input.newPassword)) {
    throw new PortalInputError("Mật khẩu mới phải từ 12 đến 128 ký tự.");
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(input.token) || !/^\d{6}$/.test(input.code)) {
    throw new PortalInputError("Nhập mã xác thực gồm 6 chữ số đã gửi tới email.");
  }
  const result = await withTransaction(async tx => {
    const checked = await checkResetChallenge(tx, input.token, input.code);
    if ("error" in checked) return checked;
    const challenge = checked;
    const [customer] = await tx<{ id: string; is_active: boolean; email: string | null }[]>`
      select id, is_active, email from private.customers where id = ${challenge.customer_id} for update`;
    if (!customer?.is_active) {
      return { error: "Tài khoản không khả dụng. Vui lòng liên hệ shop để được hỗ trợ." } as const;
    }
    const currentEmail = usableCustomerEmail(customer.email);
    if (currentEmail && currentEmail !== challenge.email.toLowerCase()) {
      // The account got an email after this code was sent; don't let an old code replace it.
      return { error: "Mã đã hết hạn hoặc không còn hiệu lực. Vui lòng gửi lại mã." } as const;
    }
    const linkedEmail = !currentEmail;
    if (linkedEmail) {
      const [taken] = await tx<{ id: string }[]>`
        select id from private.customers where lower(email) = lower(${challenge.email}) and id <> ${customer.id} limit 1`;
      if (taken) return { error: "Email này đã thuộc tài khoản khác. Vui lòng gửi lại mã bằng email khác." } as const;
      await tx`
        update private.customers
        set email = ${challenge.email}, email_verified_at = now(), updated_at = now()
        where id = ${customer.id}`;
    }
    const passwordHash = await hashPassword(input.newPassword);
    await tx`
      update private.customers
      set password_hash = ${passwordHash}, password_changed_at = now(), updated_at = now()
      where id = ${customer.id}`;
    await tx`
      update private.customer_sessions
      set revoked_at = now()
      where customer_id = ${customer.id} and revoked_at is null`;
    await tx`
      update private.password_reset_challenges
      set consumed_at = now()
      where customer_id = ${customer.id} and consumed_at is null`;
    return { customerId: customer.id, linkedEmail };
  });
  if ("error" in result) throw new PortalInputError(result.error);
  return { customerId: result.customerId, linkedEmail: result.linkedEmail };
}
