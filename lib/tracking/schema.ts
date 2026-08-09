import "server-only";

import type { Sql } from "postgres";
import { type DatabaseTransaction, withDatabaseReadRetry } from "@/lib/database";

type SchemaSql = Sql | DatabaseTransaction;
type TrackingSchemaState = {
  auditContext: boolean;
  tracking: boolean;
};

let cached: { expiresAt: number; state: TrackingSchemaState } | null = null;

async function readTrackingSchemaState(sql: SchemaSql): Promise<TrackingSchemaState> {
  if (cached && cached.expiresAt > Date.now()) return cached.state;

  const [row] = await sql<{ audit_context: boolean; tracking: boolean }[]>`
    select
      exists (
        select 1 from information_schema.columns
        where table_schema = 'private' and table_name = 'audit_logs'
          and column_name = 'visitor_session_id'
      ) as audit_context,
      to_regclass('private.visitors') is not null
        and to_regclass('private.visitor_sessions') is not null
        and to_regclass('private.activity_events') is not null
        and exists (
          select 1 from information_schema.columns
          where table_schema = 'private' and table_name = 'orders'
            and column_name = 'visitor_session_id'
        ) as tracking
  `;

  const state = {
    auditContext: row?.audit_context === true,
    tracking: row?.tracking === true,
  };
  cached = { expiresAt: Date.now() + 30_000, state };
  return state;
}

export async function getTrackingSchemaState(sql?: SchemaSql): Promise<TrackingSchemaState> {
  return sql
    ? readTrackingSchemaState(sql)
    : withDatabaseReadRetry((connection) => readTrackingSchemaState(connection));
}

export async function hasTrackingSchema(sql?: SchemaSql) {
  return (await getTrackingSchemaState(sql)).tracking;
}
