// Shared by the Vercel route and the local worker (no "server-only": the worker
// is a plain Node process). The MAC binds the action and the exact body.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const MONITOR_ACTIONS = ["claim", "finish", "heartbeat"] as const;
export type MonitorAction = (typeof MONITOR_ACTIONS)[number];
export const MIN_MONITOR_SECRET_LENGTH = 32;
const MAX_SKEW_SECONDS = 120;

export function monitorSignature(secret: string, action: MonitorAction, timestamp: string, body: string) {
  const digest = createHash("sha256").update(body, "utf8").digest("hex");
  return createHmac("sha256", secret).update(`accre:chatgpt-monitor:v1:${action}:${timestamp}:${digest}`).digest("hex");
}

export function signMonitorRequest(secret: string, action: MonitorAction, body: string, now = Date.now()) {
  const timestamp = Math.floor(now / 1000).toString();
  return {
    "x-monitor-timestamp": timestamp,
    "x-monitor-signature": monitorSignature(secret, action, timestamp, body),
  };
}

export function validMonitorSignature(headers: Headers, secret: string, action: MonitorAction, body: string, now = Date.now()) {
  if (secret.length < MIN_MONITOR_SECRET_LENGTH) return false;
  const timestamp = headers.get("x-monitor-timestamp");
  const signature = headers.get("x-monitor-signature");
  if (!timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  const expected = Buffer.from(monitorSignature(secret, action, timestamp, body));
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
