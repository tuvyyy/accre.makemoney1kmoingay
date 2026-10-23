import "server-only";
import postgres, { type Sql } from "postgres";
import { after } from "next/server";
import { env } from "@/lib/env";

declare global {
  var __appSql: Sql | undefined;
  var __appSqlVersion: number | undefined;
}

const DATABASE_CLIENT_VERSION = 6;
const APP_NAME = process.env.NODE_ENV === "development" ? "botacc-next-dev" : "botacc-next";
const READ_TIMEOUT_MS = process.env.NODE_ENV === "development" ? 4_000 : 8_000;
const SERVERLESS_IDLE_SECONDS = 5;

function connectionUrl() {
  const url = new URL(env.databaseUrl);
  // Session pooling avoids the split extended-query replies seen with the
  // shared Supavisor transaction pooler. Limit clients and close idle sockets
  // before the serverless instance can suspend.
  if (process.env.VERCEL && url.hostname.endsWith(".pooler.supabase.com") && url.port === "6543") url.port = "5432";
  return url.toString();
}

function keepIdleCleanupAlive() {
  if (!process.env.VERCEL) return;
  try {
    after(() => new Promise<void>((resolve) => setTimeout(resolve, SERVERLESS_IDLE_SECONDS * 1000 + 250)));
  } catch {
    // Build scripts and CLI checks do not have a request lifecycle.
  }
}

function createDatabaseClient() {
  if (!env.databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }

  return postgres(connectionUrl(), {
    max: process.env.VERCEL ? Math.min(2, env.databasePoolSize) : env.databasePoolSize,
    idle_timeout: process.env.VERCEL ? SERVERLESS_IDLE_SECONDS : 20,
    connect_timeout: 10,
    max_lifetime: process.env.VERCEL ? 60 : 60 * 30,
    prepare: false,
    connection: { application_name: APP_NAME },
    ssl: env.databaseUrl.includes("sslmode=require") ? "require" : undefined,
    onnotice: () => undefined,
  });
}

export function database(): Sql {
  keepIdleCleanupAlive();
  if (globalThis.__appSql && globalThis.__appSqlVersion !== DATABASE_CLIENT_VERSION) {
    void globalThis.__appSql.end({ timeout: 0 }).catch(() => undefined);
    globalThis.__appSql = undefined;
  }
  if (!globalThis.__appSql) {
    globalThis.__appSql = createDatabaseClient();
    globalThis.__appSqlVersion = DATABASE_CLIENT_VERSION;
  }

  return globalThis.__appSql;
}

export function isDatabaseUnavailableError(error: unknown) {
  const code = (error as { code?: string })?.code ?? "";
  const message = error instanceof Error ? error.message : "";
  return ["DB_READ_TIMEOUT", "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "CONNECTION_DESTROYED", "ECONNRESET", "EPIPE", "ETIMEDOUT", "57014", "57P01", "57P02", "57P03", "53300", "08006", "XX000"].includes(code)
    || /connection.+(?:closed|destroyed)|socket.+closed|connection terminated/i.test(message);
}

async function runDatabaseRead<T>(read: (sql: Sql) => Promise<T>, sql: Sql) {
  const query = read(sql);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      // postgres-js 3.4.9 discards the cancellation promise. A failed cancel
      // can become an unhandled rejection and terminate unrelated requests.
      // Leave this read bounded by the server's statement_timeout instead.
      const error = new Error(`Database read timed out after ${READ_TIMEOUT_MS}ms`) as Error & { code: string };
      error.code = "DB_READ_TIMEOUT";
      reject(error);
    }, READ_TIMEOUT_MS);
  });

  try {
    return await Promise.race([query, timeoutPromise]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function withDatabaseReadRetry<T>(read: (sql: Sql) => Promise<T>) {
  try {
    return await runDatabaseRead(read, database());
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    // Retry reads using a fresh client, not the socket that just stalled.
    // Never close the shared pool or replay a payment/write transaction.
    await new Promise((resolve) => setTimeout(resolve, 75));
    const retryClient = createDatabaseClient();
    try {
      return await runDatabaseRead(read, retryClient);
    } finally {
      await retryClient.end({ timeout: 1 }).catch(() => undefined);
    }
  }
}

export function hasDatabaseConfig() {
  return Boolean(env.databaseUrl);
}

export type DatabaseTransaction = postgres.TransactionSql;

export async function withTransaction<T>(work: (tx: DatabaseTransaction) => Promise<T>) {
  return database().begin(async (tx) => work(tx));
}
