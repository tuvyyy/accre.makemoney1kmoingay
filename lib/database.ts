import "server-only";
import postgres, { type Sql } from "postgres";
import { env } from "@/lib/env";

declare global {
  var __appSql: Sql | undefined;
  var __appSqlVersion: number | undefined;
  var __appDbWatchdogVersion: number | undefined;
}

const DATABASE_CLIENT_VERSION = 2;
const DATABASE_WATCHDOG_VERSION = 2;
const APP_NAME = process.env.NODE_ENV === "development" ? "botacc-next-dev" : "botacc-next";

function createDatabaseClient() {
  if (!env.databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }

  return postgres(env.databaseUrl, {
    max: env.databasePoolSize,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
    prepare: false,
    connection: { application_name: APP_NAME },
    ssl: env.databaseUrl.includes("sslmode=require") ? "require" : undefined,
    onnotice: () => undefined,
  });
}

function startDevelopmentWatchdog() {
  if (process.env.NODE_ENV !== "development" || globalThis.__appDbWatchdogVersion === DATABASE_WATCHDOG_VERSION || !env.databaseUrl) return;
  globalThis.__appDbWatchdogVersion = DATABASE_WATCHDOG_VERSION;

  const watchdog = postgres(env.databaseUrl, {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
    prepare: false,
    connection: { application_name: "botacc-next-dev-watchdog" },
    ssl: env.databaseUrl.includes("sslmode=require") ? "require" : undefined,
    onnotice: () => undefined,
  });

  const timer = setInterval(() => {
    void watchdog`
      select pg_terminate_backend(pid)
      from pg_stat_activity
      where usename = current_user
        and pid <> pg_backend_pid()
        and state = 'active'
        and wait_event_type = 'Client'
        and wait_event = 'ClientRead'
        and query_start < now() - interval '60 seconds'
    `.catch(() => undefined);
  }, 30_000);
  timer.unref();
}

export function database(): Sql {
  if (globalThis.__appSql && globalThis.__appSqlVersion !== DATABASE_CLIENT_VERSION) {
    void globalThis.__appSql.end({ timeout: 0 }).catch(() => undefined);
    globalThis.__appSql = undefined;
  }
  if (!globalThis.__appSql) {
    globalThis.__appSql = createDatabaseClient();
    globalThis.__appSqlVersion = DATABASE_CLIENT_VERSION;
    startDevelopmentWatchdog();
  }

  return globalThis.__appSql;
}

function isTransientConnectionError(error: unknown) {
  const code = (error as { code?: string })?.code ?? "";
  const message = error instanceof Error ? error.message : "";
  return ["CONNECTION_CLOSED", "ECONNRESET", "EPIPE", "ETIMEDOUT", "XX000"].includes(code)
    || /connection.+closed|socket.+closed|connection terminated/i.test(message);
}

function resetDatabaseClient() {
  const current = globalThis.__appSql;
  globalThis.__appSql = undefined;
  globalThis.__appSqlVersion = undefined;
  if (current) void current.end({ timeout: 0 }).catch(() => undefined);
}

export async function withDatabaseReadRetry<T>(read: (sql: Sql) => Promise<T>) {
  try {
    return await read(database());
  } catch (error) {
    if (!isTransientConnectionError(error)) throw error;
    resetDatabaseClient();
    await new Promise((resolve) => setTimeout(resolve, 75));
    return read(database());
  }
}

export function hasDatabaseConfig() {
  return Boolean(env.databaseUrl);
}

export type DatabaseTransaction = postgres.TransactionSql;

export async function withTransaction<T>(work: (tx: DatabaseTransaction) => Promise<T>) {
  return database().begin(async (tx) => work(tx));
}
