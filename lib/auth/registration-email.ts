import "server-only";
import { randomInt } from "node:crypto";
import { database, withTransaction } from "@/lib/database";
import { hashToken, randomToken, safeEqual } from "@/lib/security/crypto";
import { hashPassword, validatePassword } from "@/lib/security/password";
import { normalizePhone } from "@/lib/otp/portal-policy";
import { PortalInputError } from "@/lib/otp/portal-service";
import type { PortalCustomer } from "@/types/otp-portal";
import { sendRegistrationEmail } from "./registration-email-delivery";
import { customerApprovalRequired } from "./customer-approval-policy";
import { normalizeRegistrationEmail, REGISTRATION_EMAIL_MAX_ATTEMPTS, REGISTRATION_EMAIL_TTL_SECONDS } from "./registration-email-policy";
import { registrationAvailability } from "./registration-availability";

export async function issueRegistrationEmail(phone: string, email: string, previousToken: string) {
  const available = await registrationAvailability(phone, email);
  if (!available.phone || !available.email) throw new PortalInputError("SĐT hoặc email đã được đăng ký. Vui lòng đăng nhập hoặc liên hệ shop.");
  const token = randomToken();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const tokenHash = hashToken(token);
  // No customer or password is stored until email verification succeeds.
  await database()`delete from private.registration_email_challenges where expires_at < now()-interval '1 day'`;
  await database()`insert into private.registration_email_challenges(token_hash,phone,email,code_hash,expires_at)
    values(${tokenHash},${phone},${email},${hashToken(`${token}:${code}`)},now()+${REGISTRATION_EMAIL_TTL_SECONDS}*interval '1 second')`;
  try {
    await sendRegistrationEmail(email, code, tokenHash);
    await withTransaction(async tx => {
      await tx`update private.registration_email_challenges set sent_at=now() where token_hash=${tokenHash}`;
      if (previousToken) await tx`update private.registration_email_challenges set consumed_at=now()
        where token_hash=${hashToken(previousToken)} and consumed_at is null`;
    });
  } catch (error) {
    await database()`delete from private.registration_email_challenges where token_hash=${tokenHash}`;
    throw error;
  }
  return token;
}

export async function registerEmailVerifiedCustomer(input: {
  phone: string; email: string; password: string; code: string; token: string;
}) {
  const phone = normalizePhone(input.phone);
  const email = normalizeRegistrationEmail(input.email);
  if (!phone || !email || !validatePassword(input.password))
    throw new PortalInputError("Nhập SĐT, email hợp lệ và mật khẩu từ 12–128 ký tự.");
  if (!/^[A-Za-z0-9_-]{43}$/.test(input.token) || !/^\d{6}$/.test(input.code))
    throw new PortalInputError("Nhập mã xác thực gồm 6 chữ số đã gửi tới email.");
  try {
    const result = await withTransaction(async tx => {
      const [challenge] = await tx<{
        phone: string; email: string; code_hash: string; attempts: number;
        usable: boolean;
      }[]>`select phone,email,code_hash,attempts,
        (expires_at>now() and sent_at is not null and consumed_at is null) as usable
        from private.registration_email_challenges where token_hash=${hashToken(input.token)} for update`;
      if (!challenge?.usable || challenge.attempts >= REGISTRATION_EMAIL_MAX_ATTEMPTS)
        return { error: "Mã đã hết hạn hoặc không còn hiệu lực. Vui lòng gửi lại mã." };
      if (challenge.phone !== phone || challenge.email !== email
        || !safeEqual(hashToken(`${input.token}:${input.code}`), challenge.code_hash)) {
        // Return first and throw AFTER commit, so failed attempts cannot roll back.
        await tx`update private.registration_email_challenges set attempts=attempts+1 where token_hash=${hashToken(input.token)}`;
        return { error: "Mã xác thực chưa đúng. Vui lòng kiểm tra lại email." };
      }
      const passwordHash = await hashPassword(input.password);
      const approval = customerApprovalRequired() ? "PENDING" : "APPROVED";
      const [customer] = await tx<PortalCustomer[]>`
        insert into private.customers(name,contact,phone,email,password_hash,password_changed_at,is_active,approval_status,email_verified_at,approved_at)
        values(${phone},${phone},${phone},${email},${passwordHash},now(),true,${approval},now(),
          case when ${approval}='APPROVED' then now() else null end)
        returning id,name,email,phone,approval_status,is_active`;
      await tx`update private.registration_email_challenges set consumed_at=now() where token_hash=${hashToken(input.token)}`;
      return { customer };
    });
    if (result.error) throw new PortalInputError(result.error);
    return result.customer!;
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      throw new PortalInputError("SĐT hoặc email đã được đăng ký. Vui lòng đăng nhập hoặc liên hệ shop.");
    throw error;
  }
}
