import "server-only";
import { createHash } from "node:crypto";
import { database } from "@/lib/database";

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
  metadata?: Record<string, unknown>;
}) {
  const sql = database();
  await sql`
    insert into private.audit_logs (
      event_type, actor_type, actor_id, order_id, outcome, ip_hash, metadata
    ) values (
      ${input.eventType}, ${input.actorType}, ${input.actorId ?? null},
      ${input.orderId ?? null}, ${input.outcome}, ${privacyHash(input.ip)},
      ${sql.json((input.metadata ?? {}) as never)}
    )
  `;
}
