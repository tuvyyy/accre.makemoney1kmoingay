import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validFulfillmentWorkerSignature } from "@/lib/security/fulfillment-worker-auth";

const SECRET = "test-cron-secret-value-1234567890";

function signedRequest(domain: string, timestamp: number, secret = SECRET) {
  const sig = createHmac("sha256", secret).update(`${domain}:${timestamp}`).digest("hex");
  return new Request("https://accre-shop.vercel.app/api/cron/process-fulfillment-jobs", {
    method: "POST",
    headers: {
      "x-fulfillment-timestamp": String(timestamp),
      "x-fulfillment-signature": sig,
    },
  });
}

describe("fulfillment worker HMAC signature", () => {
  it("accepts a fresh purpose-bound signature", () => {
    const now = 1_750_000_000_000;
    const ts = Math.floor(now / 1000);
    expect(validFulfillmentWorkerSignature(signedRequest("accre:fulfillment-jobs:v1", ts), SECRET, now)).toBe(true);
  });

  it("rejects expired timestamps (> 60s skew)", () => {
    const now = 1_750_000_000_000;
    const oldTs = Math.floor(now / 1000) - 61;
    expect(validFulfillmentWorkerSignature(signedRequest("accre:fulfillment-jobs:v1", oldTs), SECRET, now)).toBe(false);
  });

  it("rejects signatures created for the order-expiration domain", () => {
    const now = 1_750_000_000_000;
    const ts = Math.floor(now / 1000);
    expect(validFulfillmentWorkerSignature(signedRequest("accre:order-expiration:v1", ts), SECRET, now)).toBe(false);
  });

  it("rejects missing secret or wrong secret", () => {
    const now = 1_750_000_000_000;
    const ts = Math.floor(now / 1000);
    expect(validFulfillmentWorkerSignature(signedRequest("accre:fulfillment-jobs:v1", ts, "wrong-secret"), SECRET, now)).toBe(false);
    expect(validFulfillmentWorkerSignature(signedRequest("accre:fulfillment-jobs:v1", ts), "", now)).toBe(false);
  });
});
