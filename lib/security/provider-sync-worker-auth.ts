import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";

// Keep the reusable cron secret in Vault and pass only a short-lived,
// purpose-bound MAC through pg_net's request queue.
export function validProviderSyncWorkerSignature(request: Request, secret: string, now = Date.now()) {
  const timestamp = request.headers.get("x-provider-sync-timestamp");
  const signature = request.headers.get("x-provider-sync-signature");
  if (!secret || !timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 60) return false;
  const expected = createHmac("sha256", secret).update(`accre:provider-sync:v1:${timestamp}`).digest("hex");
  return safeEqual(signature, expected);
}
