import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validOrderExpirationSignature } from "@/lib/security/expiration-worker-auth";

const secret = "test-expiration-secret-with-32-bytes";
const timestamp = "1792396800";
const now = Number(timestamp) * 1000;
function request(purpose = "accre:order-expiration:v1:", signedAt = timestamp) {
  return new Request("https://example.com/api/cron/expire-order-holds", { headers: {
    "x-expiration-timestamp": signedAt,
    "x-expiration-signature": createHmac("sha256", secret).update(purpose + signedAt).digest("hex"),
  } });
}
describe("short-lived expiration worker authentication", () => {
  it("accepts the scheduler signature with limited clock skew", () => {
    expect(validOrderExpirationSignature(request(), secret, now)).toBe(true);
    expect(validOrderExpirationSignature(request(), secret, now + 59_000)).toBe(true);
  });
  it("rejects stale, future, forged, wrong-purpose and missing signatures", () => {
    expect(validOrderExpirationSignature(request(), secret, now + 61_000)).toBe(false);
    expect(validOrderExpirationSignature(request(), secret, now - 61_000)).toBe(false);
    expect(validOrderExpirationSignature(request(), "wrong", now)).toBe(false);
    expect(validOrderExpirationSignature(request("other-cron:"), secret, now)).toBe(false);
    expect(validOrderExpirationSignature(new Request("https://example.com"), secret, now)).toBe(false);
  });
});
