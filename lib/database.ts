import "server-only";
import postgres, { type Sql } from "postgres";
import { env } from "@/lib/env";

declare global {
  var __appSql: Sql | undefined;
  var __appSqlVersion: number | undefined;
}

const DATABASE_CLIENT_VERSION = 4;
const APP_NAME = process.env.NODE_ENV === "development" ? "botacc-next-dev" : "botacc-next";
const READ_TIMEOUT_MS = process.env.NODE_ENV === "development" ? 4_000 : 8_000;

function createDatabaseClient() {
  if (!env.databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }

  return postgres(env.databaseUrl, {
    max: env.databasePoolSize,
    idle_timeout: process.env.VERCEL ? 5 : 20,
    connect_timeout: 10,
    max_lifetime: process.env.VERCEL ? 60 : 60 * 30,
    prepare: false,
    connection: { application_name: APP_NAME },
    ssl: env.databaseUrl.includes("sslmode=require") ? "require" : undefined,
    onnotice: () => undefined,
  });
}

export function database(): Sql {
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

function isTransientConnectionError(error: unknown) {
  const code = (error as { code?: string })?.code ?? "";
  const message = error instanceof Error ? error.message : "";
  return ["CONNECTION_CLOSED", "CONNECTION_DESTROYED", "ECONNRESET", "EPIPE", "ETIMEDOUT", "XX000"].includes(code)
    || /connection.+(?:closed|destroyed)|socket.+closed|connection terminated/i.test(message);
}

function resetDatabaseClient() {
  const current = globalThis.__appSql;
  globalThis.__appSql = undefined;
  globalThis.__appSqlVersion = undefined;
  if (current) void current.end({ timeout: 0 }).catch(() => undefined);
}

async function runDatabaseRead<T>(read: (sql: Sql) => Promise<T>) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      resetDatabaseClient();
      const error = new Error(`Database read timed out after ${READ_TIMEOUT_MS}ms`) as Error & { code: string };
      error.code = "DB_READ_TIMEOUT";
      reject(error);
    }, READ_TIMEOUT_MS);
  });

  try {
    return await Promise.race([read(database()), timeoutPromise]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function withDatabaseReadRetry<T>(read: (sql: Sql) => Promise<T>) {
  try {
    return await runDatabaseRead(read);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code !== "DB_READ_TIMEOUT" && !isTransientConnectionError(error)) throw error;
    resetDatabaseClient();
    await new Promise((resolve) => setTimeout(resolve, 75));
    return runDatabaseRead(read);
  }
}

export function hasDatabaseConfig() {
  return Boolean(env.databaseUrl);
}

export type DatabaseTransaction = postgres.TransactionSql;

export async function withTransaction<T>(work: (tx: DatabaseTransaction) => Promise<T>) {
  return database().begin(async (tx) => work(tx));
}
