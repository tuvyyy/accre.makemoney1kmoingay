import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("delivery encryption", () => {
  beforeAll(() => {
    vi.stubEnv("DELIVERY_ENCRYPTION_KEY_V1", Buffer.alloc(32, 7).toString("base64"));
  });

  it("uses authenticated encryption and does not contain plaintext", async () => {
    vi.resetModules();
    const { encryptDeliveryData, decryptDeliveryData } = await import("@/lib/security/crypto");
    const value = { content: "account@example.com|very-secret-password", type: "ACCOUNT" };
    const encrypted = encryptDeliveryData(value);
    expect(encrypted.ciphertext.toString("utf8")).not.toContain("very-secret-password");
    expect(encrypted.iv).toHaveLength(12);
    expect(encrypted.authTag).toHaveLength(16);
    expect(decryptDeliveryData(encrypted)).toEqual(value);
  });

  it("rejects ciphertext tampering", async () => {
    vi.resetModules();
    const { encryptDeliveryData, decryptDeliveryData } = await import("@/lib/security/crypto");
    const encrypted = encryptDeliveryData({ content: "secret" });
    encrypted.ciphertext[0] ^= 1;
    expect(() => decryptDeliveryData(encrypted)).toThrow();
  });
});
