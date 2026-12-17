import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";

// Keep the reusable cron secret in Vault and pass only a short-lived,
// purpose-bound MAC through pg_net's request queue.
export function validProviderSyncWorkerSignature(
  request: Request, secret: string, now = Date.now(), purpose: "provider-sync" | "provider-stock" = "provider-sync",
) {
  const timestamp = request.headers.get("x-provider-sync-timestamp");
  const signature = request.headers.get("x-provider-sync-signature");
  if (!secret || !timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 60) return false;
  const expected = createHmac("sha256", secret).update(`accre:${purpose}:v1:${timestamp}`).digest("hex");
  return safeEqual(signature, expected);
}
