import { createCipheriv, randomBytes } from "node:crypto";
import { input, password as passwordPrompt } from "@inquirer/prompts";
import { verify } from "@node-rs/argon2";
import * as OTPAuth from "otpauth";
import postgres from "postgres";
import qrcode from "qrcode-terminal";
import { checkRuntimeDatabase } from "./check-runtime-database.mjs";
import { loadLocalEnv, validateRuntimeDatabaseUrl } from "./runtime-env.mjs";

const ARGON_OPTIONS = {
  algorithm: 2,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  outputLen: 32,
};

function encryptionKey() {
  const key = Buffer.from(process.env.DELIVERY_ENCRYPTION_KEY_V1 ?? "", "base64");
  if (key.length !== 32) {
    throw new Error("DELIVERY_ENCRYPTION_KEY_V1 must be a base64-encoded 32-byte key");
  }
  return key;
}

async function readVerifiedToken(totp) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const token = await input({
      message: "Enter the current 6-digit code from the newly scanned QR:",
      validate: (value) => /^\d{6}$/.test(value.trim()) || "Enter exactly 6 digits",
    });
    if (totp.validate({ token: token.trim(), window: 1 }) !== null) return;
    console.log("Invalid code. Try again.");
  }
  throw new Error("MFA reset was not confirmed; database was not changed");
}

export async function resetAdminMfa() {
  loadLocalEnv();
  const validation = validateRuntimeDatabaseUrl(process.env.DATABASE_URL);
  if (!validation.ok) throw new Error(validation.reason);
  const databaseCheck = await checkRuntimeDatabase(process.env.DATABASE_URL, { print: false });
  if (!databaseCheck.ok) throw new Error(databaseCheck.message);

  const email = (await input({
    message: "Admin email:",
    validate: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) || "Enter a valid email",
  })).trim().toLowerCase();
  const suppliedPassword = await passwordPrompt({ message: "Current admin password:", mask: "*" });
  const sql = postgres(process.env.DATABASE_URL, {
    max: 1,
    connect_timeout: 10,
    prepare: false,
    ssl: "require",
  });

  try {
    const [admin] = await sql`
      select id, email, password_hash
      from private.admin_users
      where lower(email) = ${email} and is_active = true
      limit 1
    `;
    if (!admin?.password_hash || !await verify(admin.password_hash, suppliedPassword, ARGON_OPTIONS)) {
      throw new Error("Admin credential verification failed; database was not changed");
    }

    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: "AccRe",
      label: admin.email,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret,
    });
    console.log("Scan this new QR code. The previous authenticator entry will stop working:");
    await new Promise((resolve) => qrcode.generate(totp.toString(), { small: true }, (code) => {
      console.log(code);
      resolve();
    }));
    await readVerifiedToken(totp);

    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(secret.base32, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    await sql.begin(async (tx) => {
      await tx`
        update private.admin_users
        set mfa_enabled = true,
          totp_secret_ciphertext = ${ciphertext},
          totp_secret_iv = ${iv},
          totp_secret_auth_tag = ${authTag},
          totp_key_version = 1,
          session_version = session_version + 1,
          updated_at = now()
        where id = ${admin.id}
      `;
      await tx`
        update private.admin_sessions set revoked_at = now()
        where admin_user_id = ${admin.id} and revoked_at is null
      `;
      await tx`
        insert into private.audit_logs (
          event_type, actor_type, actor_id, outcome, entity_type, entity_id, metadata
        ) values (
          'ADMIN_MFA_RECOVERED', 'ADMIN', ${admin.id}, 'SUCCESS',
          'ADMIN', ${admin.id}, ${tx.json({ sessionsRevoked: true })}
        )
      `;
    });
    console.log("Admin MFA was reset successfully. Sign in again with the new authenticator code.");
  } finally {
    await sql.end({ timeout: 1 }).catch(() => undefined);
  }
}

try {
  await resetAdminMfa();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Admin MFA reset failed");
  process.exitCode = 1;
}
