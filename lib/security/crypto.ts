import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { env } from "@/lib/env";

export type EncryptedValue = {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
};

function decodeAesKey(encoded: string, name: string) {
  const key = Buffer.from(encoded, "base64");

  if (key.length !== 32) {
    throw new Error(`${name} must be a base64-encoded 32-byte key`);
  }

  return key;
}

function deliveryKey(version: number) {
  if (version !== 1 || !env.deliveryEncryptionKeyV1) {
    throw new Error(`Delivery encryption key version ${version} is unavailable`);
  }

  return decodeAesKey(env.deliveryEncryptionKeyV1, "DELIVERY_ENCRYPTION_KEY_V1");
}

function encryptBytes(plaintext: Buffer, key: Buffer, keyVersion: number): EncryptedValue {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { ciphertext, iv, authTag: cipher.getAuthTag(), keyVersion };
}

function decryptBytes(value: EncryptedValue, key: Buffer) {
  const decipher = createDecipheriv("aes-256-gcm", key, value.iv);
  decipher.setAuthTag(value.authTag);
  return Buffer.concat([decipher.update(value.ciphertext), decipher.final()]);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function randomToken(bytes = 32) {
  if (bytes < 16) {
    throw new Error("Security tokens must contain at least 128 bits");
  }

  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(actual: string | null | undefined, expected: string) {
  if (!actual || !expected) return false;
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function encryptDeliveryData(value: Record<string, unknown>): EncryptedValue {
  const keyVersion = 1;
  return encryptBytes(Buffer.from(JSON.stringify(value), "utf8"), deliveryKey(keyVersion), keyVersion);
}

export function decryptDeliveryData(value: EncryptedValue): Record<string, unknown> {
  const plaintext = decryptBytes(value, deliveryKey(value.keyVersion));
  const parsed: unknown = JSON.parse(plaintext.toString("utf8"));

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Decrypted delivery payload has an invalid shape");
  }

  return parsed as Record<string, unknown>;
}

export function encryptServerSecret(secret: string) {
  const keyVersion = 1;
  return encryptBytes(Buffer.from(secret, "utf8"), deliveryKey(keyVersion), keyVersion);
}

export function decryptServerSecret(value: EncryptedValue) {
  return decryptBytes(value, deliveryKey(value.keyVersion)).toString("utf8");
}

function otpKey(version: number) {
  const envKey = process.env[`OTP_ENCRYPTION_KEY_V${version}`] || process.env.OTP_ENCRYPTION_KEY_V1;
  if (!envKey) {
    throw new Error(`OTP encryption key version ${version} is unavailable`);
  }
  return decodeAesKey(envKey, `OTP_ENCRYPTION_KEY_V${version}`);
}

export function encryptTotpSecret(secret: string, keyVersion = 1): EncryptedValue {
  return encryptBytes(Buffer.from(secret, "utf8"), otpKey(keyVersion), keyVersion);
}

export function decryptTotpSecret(value: EncryptedValue): string {
  return decryptBytes(value, otpKey(value.keyVersion)).toString("utf8");
}

export function privacyHash(value: string | null | undefined): string | null {
  if (!value) return null;
  return createHash("sha256").update(value).digest("hex");
}

