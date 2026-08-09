import "server-only";
import { createHash } from "node:crypto";
import type { Sql } from "postgres";
import { database, type DatabaseTransaction } from "@/lib/database";
import { sanitizeMetadata } from "@/lib/tracking/privacy";
import { getTrackingSchemaState } from "@/lib/tracking/schema";

type AuditSql = Sql | DatabaseTransaction;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeUuid(value: string | null | undefined) {
  return value && UUID_PATTERN.test(value) ? value : null;
}

export function privacyHash(value: string | null | undefined) {
  if (!value) return null;
  return createHash("sha256").update(value).digest("hex");
}

export async function writeAuditLog(input: {
  eventType: string;
  actorType: "ADMIN" | "CUSTOMER" | "SYSTEM" | "ANONYMOUS";
  actorId?: string | null;
  orderId?: string | null;
  outcome: "SUCCESS" | "FAILURE" | "DENIED" | "DUPLICATE" | "MISMATCH" | "UNKNOWN";
  ip?: string | null;
  userAgent?: string | null;
  authSessionId?: string | null;
  visitorId?: string | null;
  visitorSessionId?: string | null;
  requestId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  sql?: AuditSql;
}) {
  const sql = input.sql ?? database();
  const metadata = sanitizeMetadata(input.metadata);
  const schema = await getTrackingSchemaState(sql);
  if (!schema.auditContext) {
    await sql`
      insert into private.audit_logs (
        event_type, actor_type, actor_id, order_id, outcome, ip_hash, metadata
      ) values (
        ${input.eventType}, ${input.actorType}, ${safeUuid(input.actorId)},
        ${safeUuid(input.orderId)}, ${input.outcome}, ${privacyHash(input.ip)},
        ${sql.json(metadata as never)}
      )
    `;
    return;
  }

  await sql`
    insert into private.audit_logs (
      event_type, actor_type, actor_id, order_id, outcome, ip_hash, user_agent_hash,
      auth_session_id, visitor_id, visitor_session_id, request_id,
      entity_type, entity_id, metadata
    ) values (
      ${input.eventType}, ${input.actorType}, ${safeUuid(input.actorId)},
      ${safeUuid(input.orderId)}, ${input.outcome}, ${privacyHash(input.ip)},
      ${privacyHash(input.userAgent)}, ${safeUuid(input.authSessionId)},
      ${safeUuid(input.visitorId)}, ${safeUuid(input.visitorSessionId)},
      ${input.requestId ?? null}, ${input.entityType ?? null}, ${input.entityId ?? null},
      ${sql.json(metadata as never)}
    )
  `;
}
