import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";

// pg_net's request queue may be readable by other database roles. Keep the
// reusable cron secret in Vault; put only a short-lived, purpose-bound MAC in
// that queue. Other cron endpoints must never accept this signature.
export function validOrderExpirationSignature(request: Request, secret: string, now = Date.now()) {
  const timestamp = request.headers.get("x-expiration-timestamp");
  const signature = request.headers.get("x-expiration-signature");
  if (!secret || !timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 60) return false;
  const expected = createHmac("sha256", secret).update(`accre:order-expiration:v1:${timestamp}`).digest("hex");
  return safeEqual(signature, expected);
}
