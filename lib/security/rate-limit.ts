import "server-only";
import { createHash } from "node:crypto";
import { database } from "@/lib/database";

function subjectHash(subject: string) {
  return createHash("sha256").update(subject.toLowerCase()).digest("hex");
}

export function rateLimitDecision(attempts: number, blocked: boolean, limit: number) {
  return {
    allowed: !blocked && attempts <= limit,
    remaining: Math.max(0, limit - attempts),
  };
}

export async function consumeRateLimit(input: {
  scope: string;
  subject: string;
  limit: number;
  windowSeconds: number;
  blockSeconds?: number;
}) {
  const sql = database();
  const [row] = await sql<{ attempts: number; blocked: boolean }[]>`
    insert into private.rate_limits (
      scope, subject_hash, window_started_at, attempts, blocked_until
    ) values (
      ${input.scope}, ${subjectHash(input.subject)}, now(), 1, null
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
        when private.rate_limits.blocked_until > now() then private.rate_limits.blocked_until
        when private.rate_limits.attempts + 1 > ${input.limit}
          then now() + (${input.blockSeconds ?? input.windowSeconds} * interval '1 second')
        else null
      end
    returning attempts, coalesce(blocked_until > now(), false) as blocked
  `;

  return rateLimitDecision(row.attempts, row.blocked, input.limit);
}
