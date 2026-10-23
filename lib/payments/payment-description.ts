import { createHash } from "node:crypto";

export const PAYMENT_DESCRIPTIONS = [
  "tra tien an sang",
  "tra tien ca phe",
  "tra tien an trua",
  "tra tien an toi",
  "li xi nam moi",
  "gui tien tra sua",
  "tra tien an vat",
  "gui chut qua nho",
] as const;

// Vary between orders but remain stable across retries/concurrent requests.
// Bank reconciliation uses the signed payOS orderCode, not this display text.
export function paymentDescriptionForOrder(orderId: string) {
  const digest = createHash("sha256").update(`accre-payment:${orderId}`).digest();
  return PAYMENT_DESCRIPTIONS[digest.readUInt32BE(0) % PAYMENT_DESCRIPTIONS.length];
}
