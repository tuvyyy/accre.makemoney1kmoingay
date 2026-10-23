import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { database, withDatabaseReadRetry, withTransaction } from "@/lib/database";
import { hashToken, randomToken, safeEqual } from "@/lib/security/crypto";
import { enforceSameOrigin } from "@/lib/security/request";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";
import { hasCustomerApprovalSchema } from "@/lib/auth/customer-approval-schema";
import { privacyHash } from "@/lib/security/audit";
import { normalizeAdminRole, type AdminRole } from "@/lib/auth/rbac";
import { otpPortalEnabled, REMEMBER_CUSTOMER_SECONDS } from "@/lib/otp/portal-policy";
import { createPortalSession } from "@/lib/otp/portal-session";

export const ADMIN_SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-admin_session" : "admin_session";
export const CUSTOMER_SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-customer_session" : "customer_session";
const ADMIN_CSRF_COOKIE = "admin_csrf";
const CUSTOMER_CSRF_COOKIE = "customer_csrf";
const PREAUTH_CSRF_COOKIE = "preauth_csrf";

const IDLE_SECONDS = 2 * 60 * 60;
const ABSOLUTE_SECONDS = 12 * 60 * 60;
const REAUTH_SECONDS = 10 * 60;

type SessionKind = "admin" | "customer";

function cookieOptions(httpOnly: boolean) {
  return {
    httpOnly,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: ABSOLUTE_SECONDS,
  };
}

export function setSessionCookies(response: NextResponse, kind: SessionKind, rawToken: string, csrfToken: string, rememberMe = false) {
  const maxAge = kind === "customer" && rememberMe ? REMEMBER_CUSTOMER_SECONDS : ABSOLUTE_SECONDS;
  response.cookies.set(kind === "admin" ? ADMIN_SESSION_COOKIE : CUSTOMER_SESSION_COOKIE, rawToken, { ...cookieOptions(true), maxAge });
  response.cookies.set(kind === "admin" ? ADMIN_CSRF_COOKIE : CUSTOMER_CSRF_COOKIE, csrfToken, { ...cookieOptions(false), maxAge });
}

export function clearSessionCookies(response: NextResponse, kind: SessionKind) {
  response.cookies.set(kind === "admin" ? ADMIN_SESSION_COOKIE : CUSTOMER_SESSION_COOKIE, "", { ...cookieOptions(true), maxAge: 0 });
  response.cookies.set(kind === "admin" ? ADMIN_CSRF_COOKIE : CUSTOMER_CSRF_COOKIE, "", { ...cookieOptions(false), maxAge: 0 });
}

type SessionRequestContext = { ip?: string | null; userAgent?: string | null; rememberMe?: boolean; deviceToken?: string | null };

export async function createAdminSession(
  admin: { id: string; session_version: number },
  mfaVerified: boolean,
  context: SessionRequestContext = {},
) {
  const rawToken = randomToken();
  const csrfToken = randomToken();
  const [created] = await database()<{ id: string }[]>`
    insert into private.admin_sessions (
      admin_user_id, token_hash, csrf_token_hash, mfa_verified_at,
      expires_at, absolute_expires_at, session_version, ip_hash, user_agent_hash
    ) values (
      ${admin.id}, ${hashToken(rawToken)}, ${hashToken(csrfToken)},
      ${mfaVerified ? new Date() : null}, now() + interval '2 hours',
      now() + interval '12 hours', ${admin.session_version},
      ${privacyHash(context.ip)}, ${privacyHash(context.userAgent)}
    )
    returning id
  `;
  return { rawToken, csrfToken, sessionId: created.id };
}

export async function createCustomerSession(customerId: string, context: SessionRequestContext = {}) {
  const rawToken = randomToken();
  const csrfToken = randomToken();
  if (otpPortalEnabled()) {
    return { rawToken, csrfToken, ...await createPortalSession(customerId, rawToken, csrfToken, context) };
  }
  const [created] = await database()<{ id: string }[]>`
    insert into private.customer_sessions (
      customer_id, token_hash, csrf_token_hash, expires_at, absolute_expires_at,
      ip_hash, user_agent_hash
    ) values (
      ${customerId}, ${hashToken(rawToken)}, ${hashToken(csrfToken)},
      now() + interval '2 hours', now() + interval '12 hours',
      ${privacyHash(context.ip)}, ${privacyHash(context.userAgent)}
    )
    returning id
  `;
  return { rawToken, csrfToken, sessionId: created.id };
}

export type AdminSession = {
  sessionId: string;
  adminId: string;
  email: string;
  role: AdminRole;
  mfaVerified: boolean;
  reauthRequired: boolean;
};

async function readAdminSession(): Promise<AdminSession | null> {
  if (isDevAdminAuthBypassEnabled()) {
    return {
      sessionId: "dev-bypass",
      adminId: "dev-bypass",
      email: "local-development@accre.local",
      role: "OWNER",
      mfaVerified: true,
      reauthRequired: false,
    };
  }

  const rawToken = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!rawToken) return null;
  const [row] = await withDatabaseReadRetry((sql) => sql<{
    session_id: string; admin_id: string; email: string; role: string;
    mfa_verified: boolean; reauth_required: boolean;
  }[]>`
    with valid_session as materialized (
      select s.id as session_id, s.last_seen_at, s.absolute_expires_at,
        u.id as admin_id, u.email, u.role,
        s.mfa_verified_at is not null as mfa_verified,
        s.last_reauthenticated_at < now() - interval '10 minutes' as reauth_required
      from private.admin_sessions s
      join private.admin_users u on u.id = s.admin_user_id
      where s.token_hash = ${hashToken(rawToken)}
        and s.revoked_at is null and u.is_active = true
        and s.session_version = u.session_version
        and s.expires_at > now() and s.absolute_expires_at > now()
      limit 1
    ), touched as (
      update private.admin_sessions s set
        last_seen_at = now(),
        expires_at = least(now() + interval '2 hours', valid_session.absolute_expires_at)
      from valid_session
      where s.id = valid_session.session_id
        and valid_session.last_seen_at < now() - interval '1 minute'
      returning s.id
    )
    select session_id, admin_id, email, role, mfa_verified, reauth_required
    from valid_session
  `);
  return row ? {
    sessionId: row.session_id,
    adminId: row.admin_id,
    email: row.email,
    role: normalizeAdminRole(row.role),
    mfaVerified: row.mfa_verified,
    reauthRequired: row.reauth_required,
  } : null;
}

// React cache is scoped to one server render; it never shares authentication
// between requests. Layout and page permission checks reuse the same read.
export const getAdminSession = cache(readAdminSession);

export async function getCustomerSession() {
  const rawToken = (await cookies()).get(CUSTOMER_SESSION_COOKIE)?.value;
  if (!rawToken) return null;
  type CustomerSessionRow = { session_id: string; customer_id: string; email: string | null; name: string | null };
  let row: CustomerSessionRow | undefined;
  if (otpPortalEnabled()) {
    [row] = await withDatabaseReadRetry((sql) => sql<CustomerSessionRow[]>`
      update private.customer_sessions s set last_seen_at=now(),
        expires_at=least(now() + case when s.remember_me then interval '30 days' else interval '2 hours' end, absolute_expires_at)
      from private.customers c
      where s.customer_id=c.id and s.token_hash=${hashToken(rawToken)}
        and s.revoked_at is null and c.is_active=true and c.approval_status='APPROVED'
        and s.expires_at>now() and s.absolute_expires_at>now()
      returning s.id as session_id,c.id as customer_id,c.email,c.name`);
  } else if (await hasCustomerApprovalSchema()) {
    [row] = await withDatabaseReadRetry((sql) => sql<CustomerSessionRow[]>`
      update private.customer_sessions s set
        last_seen_at = now(), expires_at = least(now() + interval '2 hours', absolute_expires_at)
      from private.customers c
      where s.customer_id = c.id and s.token_hash = ${hashToken(rawToken)}
        and s.revoked_at is null and c.is_active = true
        and c.approval_status = 'APPROVED'
        and s.expires_at > now() and s.absolute_expires_at > now()
      returning s.id as session_id, c.id as customer_id, c.email, c.name
    `);
  } else {
    [row] = await withDatabaseReadRetry((sql) => sql<CustomerSessionRow[]>`
      update private.customer_sessions s set
        last_seen_at = now(), expires_at = least(now() + interval '2 hours', absolute_expires_at)
      from private.customers c
      where s.customer_id = c.id and s.token_hash = ${hashToken(rawToken)}
        and s.revoked_at is null and c.is_active = true
        and s.expires_at > now() and s.absolute_expires_at > now()
      returning s.id as session_id, c.id as customer_id, c.email, c.name
    `);
  }
  return row ?? null;
}

export async function rotateAdminSession(
  sessionId: string,
  mfaVerified: boolean,
  context: SessionRequestContext = {},
) {
  return withTransaction(async (tx) => {
    const [session] = await tx<{ admin_user_id: string; session_version: number }[]>`
      update private.admin_sessions set revoked_at = now()
      where id = ${sessionId} and revoked_at is null
      returning admin_user_id, session_version
    `;
    if (!session) throw new Error("Admin session is no longer valid");
    const rawToken = randomToken();
    const csrfToken = randomToken();
    const [created] = await tx<{ id: string }[]>`
      insert into private.admin_sessions (
        admin_user_id, token_hash, csrf_token_hash, mfa_verified_at,
        expires_at, absolute_expires_at, session_version, ip_hash, user_agent_hash
      ) values (
        ${session.admin_user_id}, ${hashToken(rawToken)}, ${hashToken(csrfToken)},
        ${mfaVerified ? new Date() : null}, now() + interval '15 minutes',
        now() + interval '8 hours', ${session.session_version},
        ${privacyHash(context.ip)}, ${privacyHash(context.userAgent)}
      )
      returning id
    `;
    return { rawToken, csrfToken, sessionId: created.id };
  });
}

export async function requireCsrf(request: Request, kind: SessionKind) {
  const originFailure = enforceSameOrigin(request);
  if (originFailure) return originFailure;
  const csrfToken = request.headers.get("x-csrf-token");
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(kind === "admin" ? ADMIN_CSRF_COOKIE : CUSTOMER_CSRF_COOKIE)?.value;
  if (!safeEqual(csrfToken, cookieToken ?? "")) return new Response(null, { status: 403 });

  const sessionToken = cookieStore.get(kind === "admin" ? ADMIN_SESSION_COOKIE : CUSTOMER_SESSION_COOKIE)?.value;
  if (!sessionToken || !csrfToken) return new Response(null, { status: 403 });
  const table = kind === "admin" ? "admin_sessions" : "customer_sessions";
  const rows = await database().unsafe<{ csrf_token_hash: string }[]>(
    `select csrf_token_hash from private.${table} where token_hash = $1 and revoked_at is null`,
    [hashToken(sessionToken)],
  );
  return rows[0] && safeEqual(rows[0].csrf_token_hash, hashToken(csrfToken)) ? null : new Response(null, { status: 403 });
}

export function setPreauthCsrfCookie(response: NextResponse, token: string) {
  response.cookies.set(PREAUTH_CSRF_COOKIE, token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60,
  });
}

export async function requirePreauthCsrf(request: Request) {
  const originFailure = enforceSameOrigin(request);
  if (originFailure) return originFailure;
  const cookieToken = (await cookies()).get(PREAUTH_CSRF_COOKIE)?.value;
  return safeEqual(request.headers.get("x-csrf-token"), cookieToken ?? "")
    ? null
    : new Response(null, { status: 403 });
}

export const sessionPolicy = { idleSeconds: IDLE_SECONDS, absoluteSeconds: ABSOLUTE_SECONDS, reauthSeconds: REAUTH_SECONDS };
