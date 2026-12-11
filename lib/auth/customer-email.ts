import "server-only";
import { randomInt } from "node:crypto";
import { database, withTransaction } from "@/lib/database";
import { hashToken, randomToken, safeEqual } from "@/lib/security/crypto";
import { PortalInputError } from "@/lib/otp/portal-service";
import { sendCustomerEmailVerification } from "./registration-email-delivery";
import { normalizeRegistrationEmail, usableCustomerEmail } from "./registration-email-policy";
import { CUSTOMER_EMAIL_MAX_ATTEMPTS, CUSTOMER_EMAIL_TTL_SECONDS } from "./customer-email-policy";

const ALREADY_LINKED = "Tài khoản đã có email. Liên hệ shop nếu cần đổi email.";
const EMAIL_TAKEN = "Email này đã được dùng cho tài khoản khác. Vui lòng dùng email khác.";

export async function customerEmailStatus(customerId: string) {
  const [row] = await database()<{ email: string | null }[]>`
    select email from private.customers where id = ${customerId} limit 1`;
  return { hasEmail: Boolean(usableCustomerEmail(row?.email)) };
}

export async function issueCustomerEmailVerification(customerId: string, rawEmail: unknown, previousToken: string) {
  const email = normalizeRegistrationEmail(rawEmail);
  if (!usableCustomerEmail(email)) throw new PortalInputError("Nhập email hợp lệ.");
  const [customer] = await database()<{ email: string | null; taken: boolean }[]>`
    select c.email,
      exists(select 1 from private.customers o where lower(o.email) = lower(${email!}) and o.id <> c.id) as taken
    from private.customers c where c.id = ${customerId} limit 1`;
  if (!customer) throw new PortalInputError("Phiên đăng nhập không còn hiệu lực. Vui lòng đăng nhập lại.");
  if (usableCustomerEmail(customer.email)) throw new PortalInputError(ALREADY_LINKED);
  if (customer.taken) throw new PortalInputError(EMAIL_TAKEN);

  const token = randomToken();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const tokenHash = hashToken(token);
  await database()`delete from private.customer_email_challenges where expires_at < now() - interval '1 day'`;
  await database()`
    insert into private.customer_email_challenges (token_hash, customer_id, email, code_hash, expires_at)
    values (${tokenHash}, ${customerId}, ${email!}, ${hashToken(`${token}:${code}`)},
      now() + ${CUSTOMER_EMAIL_TTL_SECONDS} * interval '1 second')`;
  try {
    await sendCustomerEmailVerification(email!, code, tokenHash);
    await withTransaction(async tx => {
      await tx`update private.customer_email_challenges set sent_at = now() where token_hash = ${tokenHash}`;
      if (previousToken) {
        await tx`
          update private.customer_email_challenges set consumed_at = now()
          where token_hash = ${hashToken(previousToken)} and customer_id = ${customerId} and consumed_at is null`;
      }
    });
  } catch (error) {
    await database()`delete from private.customer_email_challenges where token_hash = ${tokenHash}`;
    throw error;
  }
  return { token, email: email! };
}

export async function confirmCustomerEmail(input: { customerId: string; code: string; token: string }) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(input.token)) {
    throw new PortalInputError("Mã đã hết hạn hoặc không còn hiệu lực. Vui lòng gửi lại mã.");
  }
  if (!/^\d{6}$/.test(input.code)) throw new PortalInputError("Nhập mã xác thực gồm 6 chữ số đã gửi tới email.");
  const tokenHash = hashToken(input.token);
  try {
    const result = await withTransaction(async tx => {
      const [challenge] = await tx<{ email: string; code_hash: string; attempts: number; usable: boolean }[]>`
        select email, code_hash, attempts,
          (expires_at > now() and sent_at is not null and consumed_at is null) as usable
        from private.customer_email_challenges
        where token_hash = ${tokenHash} and customer_id = ${input.customerId}
        for update`;
      if (!challenge?.usable || challenge.attempts >= CUSTOMER_EMAIL_MAX_ATTEMPTS) {
        return { error: "Mã đã hết hạn hoặc không còn hiệu lực. Vui lòng gửi lại mã." };
      }
      if (!safeEqual(hashToken(`${input.token}:${input.code}`), challenge.code_hash)) {
        // Return first and throw AFTER commit, so failed attempts cannot roll back.
        await tx`update private.customer_email_challenges set attempts = attempts + 1 where token_hash = ${tokenHash}`;
        return { error: "Mã xác thực chưa đúng. Vui lòng kiểm tra lại email." };
      }
      const [customer] = await tx<{ email: string | null }[]>`
        select email from private.customers where id = ${input.customerId} for update`;
      if (!customer) return { error: "Phiên đăng nhập không còn hiệu lực. Vui lòng đăng nhập lại." };
      if (usableCustomerEmail(customer.email)) return { error: ALREADY_LINKED };
      await tx`
        update private.customers
        set email = ${challenge.email}, email_verified_at = now(), updated_at = now()
        where id = ${input.customerId}`;
      await tx`
        update private.customer_email_challenges set consumed_at = now()
        where customer_id = ${input.customerId} and consumed_at is null`;
      return { email: challenge.email };
    });
    if (result.error) throw new PortalInputError(result.error);
    return { email: result.email! };
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw new PortalInputError(EMAIL_TAKEN);
    throw error;
  }
}
