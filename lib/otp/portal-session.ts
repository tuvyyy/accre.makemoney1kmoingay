import "server-only";
import { database, withTransaction } from "@/lib/database";
import { hashToken, privacyHash, randomToken } from "@/lib/security/crypto";
import { parseUserAgent } from "@/lib/tracking/device";
import { REMEMBER_CUSTOMER_SECONDS } from "./portal-policy";

export async function createPortalSession(
  customerId: string,
  rawToken: string,
  csrfToken: string,
  context: {
    ip?: string | null;
    userAgent?: string | null;
    rememberMe?: boolean;
    deviceToken?: string | null;
  },
) {
  const deviceToken =
    context.deviceToken && /^[A-Za-z0-9_-]{40,128}$/.test(context.deviceToken)
      ? context.deviceToken
      : randomToken();
  const parsed = parseUserAgent(context.userAgent);
  return withTransaction(async (tx) => {
    const [device] = await tx<{ id: string }[]>`
      insert into private.otp_browser_devices(customer_id, token_hash)
      values(${customerId},${hashToken(deviceToken)})
      on conflict(customer_id, token_hash) do update set token_hash=excluded.token_hash
      returning id`;
    const absolute = context.rememberMe
      ? REMEMBER_CUSTOMER_SECONDS
      : 12 * 60 * 60;
    const idle = context.rememberMe ? REMEMBER_CUSTOMER_SECONDS : 2 * 60 * 60;
    const [session] = await tx<{ id: string }[]>`
      insert into private.customer_sessions(customer_id,token_hash,csrf_token_hash,expires_at,absolute_expires_at,ip_hash,user_agent_hash,remember_me)
      values(${customerId},${hashToken(rawToken)},${hashToken(csrfToken)},now()+${idle}*interval '1 second',
        now()+${absolute}*interval '1 second',${privacyHash(context.ip)},${privacyHash(context.userAgent)},${context.rememberMe === true}) returning id`;
    await tx`insert into private.otp_session_details(session_id,device_id,browser,os,device_type,user_agent,ip_hash)
      values(${session.id},${device.id},${parsed.browser},${parsed.os},${parsed.device_type},${context.userAgent?.slice(0, 1024) || ""},${privacyHash(context.ip)})`;
    await tx`insert into private.otp_access_events(customer_id,session_id,event_type,outcome)
      values(${customerId},${session.id},'WEB_LOGIN','SUCCESS')`;
    return { sessionId: session.id, deviceToken };
  });
}

export async function portalSessionExists(
  customerId: string,
  sessionId: string,
) {
  const [row] =
    await database()`select d.session_id from private.otp_session_details d
    join private.customer_sessions s on s.id=d.session_id
    where s.id=${sessionId} and s.customer_id=${customerId} and s.revoked_at is null
      and s.expires_at>now() and s.absolute_expires_at>now()`;
  return Boolean(row);
}
