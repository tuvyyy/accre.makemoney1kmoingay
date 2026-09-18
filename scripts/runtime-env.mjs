import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

export const ENV_PATH = ".env.local";
export const ENV_BACKUP_PATH = ".env.local.backup";

export function parseEnvFile(path = ENV_PATH) {
  if (!existsSync(path)) return {};
  const result = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    result[match[1]] = value;
  }
  return result;
}

export function loadLocalEnv() {
  const values = parseEnvFile();
  for (const [name, value] of Object.entries(values)) {
    if (!process.env[name]) process.env[name] = value;
  }
  return values;
}

export function backupLocalEnv() {
  if (!existsSync(ENV_PATH)) writeFileSync(ENV_PATH, "", { encoding: "utf8", mode: 0o600 });
  copyFileSync(ENV_PATH, ENV_BACKUP_PATH);
}

export function isMissingOrPlaceholder(value) {
  if (!value?.trim()) return true;
  return /^(?:change[-_ ]?me|placeholder|todo|your[-_]|mat_khau|mật_khẩu|host|port|xxx+)/i.test(value.trim());
}

export function isValidLocalSecret(name, value) {
  if (isMissingOrPlaceholder(value) || String(value).startsWith("NEXT_PUBLIC_")) return false;
  if (name === "DELIVERY_ENCRYPTION_KEY_V1") {
    try { return Buffer.from(value, "base64").length === 32; } catch { return false; }
  }
  return Buffer.byteLength(value, "utf8") >= 32 && !/\s/.test(value);
}

export function updateEnvFile(updates, { remove = [] } = {}) {
  const original = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf8") : "";
  const lines = original.split(/\r?\n/);
  const pending = new Map(Object.entries(updates));
  const removeSet = new Set(remove);
  const next = [];
  for (const line of lines) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (!match) { next.push(line); continue; }
    const name = match[1];
    if (removeSet.has(name)) continue;
    if (pending.has(name)) {
      next.push(`${name}=${pending.get(name)}`);
      process.env[name] = String(pending.get(name));
      pending.delete(name);
    } else next.push(line);
  }
  if (pending.size) {
    if (next.length && next.at(-1) !== "") next.push("");
    for (const [name, value] of pending) {
      next.push(`${name}=${value}`);
      process.env[name] = String(value);
    }
  }
  writeFileSync(ENV_PATH, `${next.join("\n").replace(/\n+$/, "")}\n`, { encoding: "utf8", mode: 0o600 });
}

export function generatedSecrets(current = parseEnvFile()) {
  const specifications = {
    DELIVERY_ENCRYPTION_KEY_V1: () => randomBytes(32).toString("base64"),
    ADMIN_ACTION_SECRET: () => randomBytes(32).toString("base64url"),
    CRON_SECRET: () => randomBytes(32).toString("base64url"),
    JWT_SECRET: () => randomBytes(32).toString("base64url"),
  };
  const updates = {};
  for (const [name, create] of Object.entries(specifications)) {
    if (!isValidLocalSecret(name, current[name])) updates[name] = create();
  }
  const finalValues = Object.fromEntries(Object.keys(specifications).map((name) => [name, updates[name] ?? current[name]]));
  const seen = new Map();
  for (const name of Object.keys(specifications)) {
    const value = finalValues[name];
    if (seen.has(value)) {
      updates[name] = specifications[name]();
      finalValues[name] = updates[name];
    }
    seen.set(finalValues[name], name);
  }
  return updates;
}

export function validateRuntimeDatabaseUrl(value) {
  if (isMissingOrPlaceholder(value)) return { ok: false, reason: "DATABASE_URL is missing or contains a placeholder" };
  try {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) return { ok: false, reason: "DATABASE_URL must use postgres/postgresql" };
    const loginRole = decodeURIComponent(url.username).split(".")[0];
    if (!/^botacc_runtime_login(?:_[a-z0-9_]+)?$/.test(loginRole)) return { ok: false, reason: "DATABASE_URL must use botacc_runtime_login or an isolated botacc_runtime_login_* role" };
    if (!url.password) return { ok: false, reason: "DATABASE_URL is missing its password" };
    if (url.searchParams.get("sslmode") !== "require") return { ok: false, reason: "DATABASE_URL must include sslmode=require" };
    return { ok: true, url };
  } catch {
    return { ok: false, reason: "DATABASE_URL is not a valid URL" };
  }
}

export function maskedDatabaseSummary(value) {
  const validation = validateRuntimeDatabaseUrl(value);
  if (!validation.ok) return "invalid runtime database URL";
  const url = validation.url;
  const username = decodeURIComponent(url.username);
  const maskedUser = `${username.slice(0, Math.min(12, username.length))}***`;
  const maskedHost = `${url.hostname.slice(0, Math.min(4, url.hostname.length))}***`;
  return `user=${maskedUser} host=${maskedHost} database=${url.pathname.slice(1) || "postgres"}`;
}
