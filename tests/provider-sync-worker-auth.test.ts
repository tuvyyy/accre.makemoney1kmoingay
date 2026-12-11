import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validProviderSyncWorkerSignature } from "@/lib/security/provider-sync-worker-auth";

const SECRET = "test-cron-secret-value-1234567890";

function signedRequest(domain: string, timestamp: number, secret = SECRET) {
  const sig = createHmac("sha256", secret).update(`${domain}:${timestamp}`).digest("hex");
  return new Request("https://accre-shop.vercel.app/api/cron/sync-providers", {
    method: "POST",
    headers: {
      "x-provider-sync-timestamp": String(timestamp),
      "x-provider-sync-signature": sig,
    },
  });
}

describe("provider sync worker HMAC signature", () => {
  it("accepts a fresh purpose-bound signature", () => {
    const now = 1_750_000_000_000;
    const ts = Math.floor(now / 1000);
    expect(validProviderSyncWorkerSignature(signedRequest("accre:provider-sync:v1", ts), SECRET, now)).toBe(true);
  });

  it("rejects expired timestamps (> 60s skew)", () => {
    const now = 1_750_000_000_000;
    const oldTs = Math.floor(now / 1000) - 61;
    expect(validProviderSyncWorkerSignature(signedRequest("accre:provider-sync:v1", oldTs), SECRET, now)).toBe(false);
  });

  it("rejects signatures from other worker domains", () => {
    const now = 1_750_000_000_000;
    const ts = Math.floor(now / 1000);
    expect(validProviderSyncWorkerSignature(signedRequest("accre:fulfillment-jobs:v1", ts), SECRET, now)).toBe(false);
    expect(validProviderSyncWorkerSignature(signedRequest("accre:order-expiration:v1", ts), SECRET, now)).toBe(false);
  });
});
