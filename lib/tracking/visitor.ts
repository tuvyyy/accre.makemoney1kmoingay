import "server-only";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import type { NextResponse } from "next/server";
import { database, type DatabaseTransaction } from "@/lib/database";
import { privacyHash } from "@/lib/security/audit";
import { clientAddress } from "@/lib/security/request";
import { parseUserAgent } from "@/lib/tracking/device";
import { sanitizePath, sanitizeReferrer } from "@/lib/tracking/privacy";
import { VISITOR_SESSION_IDLE_MS } from "@/lib/tracking/session-policy";
import type { TrackingContext } from "@/types/tracking";

type TrackingSql = Sql | DatabaseTransaction;

const VISITOR_COOKIE = process.env.NODE_ENV === "production" ? "__Host-accre_visitor" : "accre_visitor";
const VISITOR_SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-accre_visit" : "accre_visit";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VISITOR_MAX_AGE = 365 * 24 * 60 * 60;
const SESSION_MAX_AGE = VISITOR_SESSION_IDLE_MS / 1_000;

function readCookie(request: Request, name: string) {
  const cookie = request.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    const value = decodeURIComponent(part.slice(separator + 1).trim());
    return UUID_PATTERN.test(value) ? value : null;
  }
  return null;
}

function requestId(request: Request) {
  const supplied = request.headers.get("x-request-id") ?? request.headers.get("x-vercel-id");
  return supplied && /^[a-z0-9._:/-]{1,128}$/i.test(supplied) ? supplied : randomUUID();
}

export type ResolvedTrackingContext = {
  context: TrackingContext;
  refreshVisitorCookie: boolean;
  refreshSessionCookie: boolean;
};

export async function resolveTrackingContext(
  request: Request,
  options: {
    customerId?: string | null;
    landingPath?: string | null;
    sql?: TrackingSql;
  } = {},
): Promise<ResolvedTrackingContext> {
  const sql = options.sql ?? database();
  const userAgent = request.headers.get("user-agent");
  const device = parseUserAgent(userAgent);
  const ipHash = privacyHash(clientAddress(request));
  const userAgentHash = privacyHash(userAgent);
  const referrer = sanitizeReferrer(request.headers.get("referer"));
  const landingPath = sanitizePath(options.landingPath)
    ?? sanitizePath(referrer ? new URL(referrer).pathname : null);

  let visitorId = readCookie(request, VISITOR_COOKIE);
  let refreshVisitorCookie = false;
  if (visitorId) {
    const [visitor] = await sql<{ id: string }[]>`
      with known as materialized (
        select id, last_seen_at from private.visitors where id = ${visitorId}
      ), touched as (
        update private.visitors visitor set last_seen_at = now()
        from known where visitor.id = known.id and known.last_seen_at < now() - interval '1 minute'
        returning visitor.id
      )
      select id from known
    `;
    if (!visitor) visitorId = null;
  }
  if (!visitorId) {
    visitorId = randomUUID();
    await sql`
      insert into private.visitors (id, first_landing_path, first_referrer)
      values (${visitorId}, ${landingPath}, ${referrer})
    `;
    refreshVisitorCookie = true;
  }

  let sessionId = readCookie(request, VISITOR_SESSION_COOKIE);
  if (sessionId) {
    const [session] = await sql<{ id: string }[]>`
      with active as materialized (
        select id, customer_id, last_seen_at
        from private.visitor_sessions
        where id = ${sessionId}
          and visitor_id = ${visitorId}
          and ended_at is null
          and last_seen_at >= now() - (${SESSION_MAX_AGE} * interval '1 second')
      ), touched as (
        update private.visitor_sessions session set
          last_seen_at = case when active.last_seen_at < now() - interval '1 minute' then now() else active.last_seen_at end,
          customer_id = coalesce(${options.customerId ?? null}::uuid, active.customer_id)
        from active
        where session.id = active.id
          and (active.last_seen_at < now() - interval '1 minute'
            or (${options.customerId ?? null}::uuid is not null and active.customer_id is distinct from ${options.customerId ?? null}::uuid))
        returning session.id
      )
      select id from active
    `;
    if (!session) {
      await sql`
        update private.visitor_sessions
        set ended_at = coalesce(ended_at, last_seen_at)
        where id = ${sessionId} and visitor_id = ${visitorId} and ended_at is null
      `;
      sessionId = null;
    }
  }
  if (!sessionId) {
    sessionId = randomUUID();
    await sql`
      insert into private.visitor_sessions (
        id, visitor_id, customer_id, ip_hash, user_agent_hash,
        device_type, browser, os, landing_path, referrer, is_bot
      ) values (
        ${sessionId}, ${visitorId}, ${options.customerId ?? null}, ${ipHash}, ${userAgentHash},
        ${device.device_type}, ${device.browser}, ${device.os}, ${landingPath}, ${referrer}, ${device.is_bot}
      )
    `;
  }

  return {
    context: {
      visitorId,
      sessionId,
      customerId: options.customerId ?? null,
      ipHash,
      userAgentHash,
      deviceType: device.device_type,
      browser: device.browser,
      os: device.os,
      isBot: device.is_bot,
      requestId: requestId(request),
    },
    refreshVisitorCookie,
    refreshSessionCookie: true,
  };
}

export function applyTrackingCookies(response: NextResponse, resolved: ResolvedTrackingContext) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
  if (resolved.refreshVisitorCookie) {
    response.cookies.set(VISITOR_COOKIE, resolved.context.visitorId, {
      ...options,
      maxAge: VISITOR_MAX_AGE,
    });
  }
  if (resolved.refreshSessionCookie) {
    response.cookies.set(VISITOR_SESSION_COOKIE, resolved.context.sessionId, {
      ...options,
      maxAge: SESSION_MAX_AGE,
    });
  }
}

export const trackingCookieNames = {
  visitor: VISITOR_COOKIE,
  session: VISITOR_SESSION_COOKIE,
};
