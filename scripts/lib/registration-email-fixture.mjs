import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Reads only the launcher's private loopback inbox. Never prints a code.
export async function latestRegistrationCode(email) {
  assert.match(email, /@preview\.invalid$/);
  const state = JSON.parse(await readFile(fileURLToPath(new URL("../../.secrets/otp-portal-preview/connection.json", import.meta.url)), "utf8"));
  assert.equal(state.emailDelivery ?? "local", "local", "Fixture inbox cannot be used in Gmail mode.");
  const inbox = JSON.parse(await readFile(fileURLToPath(new URL("../../.secrets/otp-portal-preview/emails.json", import.meta.url)), "utf8"));
  const message = inbox.messages.filter(item => item.to === email).at(-1);
  const code = message?.raw.replace(/=\r\n/g, "").match(/OTP: (\d{6})/)?.[1];
  assert.ok(code, "Local registration email was not delivered");
  return code;
}
