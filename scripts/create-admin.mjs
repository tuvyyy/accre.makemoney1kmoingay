import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { confirm, input, password as passwordPrompt } from "@inquirer/prompts";
import * as OTPAuth from "otpauth";
import postgres from "postgres";
import qrcode from "qrcode-terminal";
import { pathToFileURL } from "node:url";
import { checkRuntimeDatabase } from "./check-runtime-database.mjs";
import { loadLocalEnv, updateEnvFile, validateRuntimeDatabaseUrl } from "./runtime-env.mjs";

function strongPassword(value) {
  return value.length >= 16 && value.length <= 128
    && /[a-z]/.test(value) && /[A-Z]/.test(value)
    && /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
}

async function readAdminPassword() {
  const existing = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (existing && strongPassword(existing)) return existing;
  while (true) {
    const first = await passwordPrompt({ message: "Admin password (16+ chars, upper/lower/number/symbol):", mask: "*" });
    if (!strongPassword(first)) { console.log("Password does not meet the strength policy."); continue; }
    const second = await passwordPrompt({ message: "Confirm admin password:", mask: "*" });
    if (first !== second) { console.log("Passwords do not match."); continue; }
    return first;
  }
}

async function enrollTotp(sql, admin) {
  const key = Buffer.from(process.env.DELIVERY_ENCRYPTION_KEY_V1 ?? "", "base64");
  if (key.length !== 32) throw new Error("DELIVERY_ENCRYPTION_KEY_V1 must be a base64-encoded 32-byte key");
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({ issuer: "AccRe", label: admin.email, algorithm: "SHA1", digits: 6, period: 30, secret });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret.base32, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  console.log("Scan this one-time TOTP QR code. It will not be shown again:");
  await new Promise((resolve) => qrcode.generate(totp.toString(), { small: true }, (code) => { console.log(code); resolve(); }));
  let verified = false;
  for (let attempt = 0; attempt < 5 && !verified; attempt += 1) {
    const token = await input({ message: "Enter the current 6-digit TOTP code:", validate: (value) => /^\d{6}$/.test(value.trim()) || "Enter exactly 6 digits" });
    verified = totp.validate({ token: token.trim(), window: 1 }) !== null;
    if (!verified) console.log("Invalid TOTP code. Try again.");
  }
  if (!verified) throw new Error("TOTP enrollment was not confirmed");
  await sql.begin(async (tx) => {
    await tx`
      update private.admin_users set mfa_enabled = true,
        totp_secret_ciphertext = ${ciphertext}, totp_secret_iv = ${iv},
        totp_secret_auth_tag = ${tag}, totp_key_version = 1, updated_at = now()
      where id = ${admin.id}
    `;
    await tx`insert into private.audit_logs (event_type, actor_type, actor_id, outcome, metadata) values ('ADMIN_MFA_ENROLLED', 'ADMIN', ${admin.id}, 'SUCCESS', '{}'::jsonb)`;
  });
  return true;
}

async function verifySessionSecurity(sql, adminId) {
  const rawBeforeMfa = randomBytes(32).toString("base64url");
  const rawAfterMfa = randomBytes(32).toString("base64url");
  const csrf = randomBytes(32).toString("base64url");
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  const [admin] = await sql`select session_version from private.admin_users where id = ${adminId}`;
  return sql.begin(async (tx) => {
    const [partial] = await tx`
      insert into private.admin_sessions (admin_user_id, token_hash, csrf_token_hash, mfa_verified_at, expires_at, absolute_expires_at, session_version)
      values (${adminId}, ${digest(rawBeforeMfa)}, ${digest(csrf)}, null, now()+interval '15 minutes', now()+interval '8 hours', ${admin.session_version})
      returning id, token_hash, mfa_verified_at
    `;
    const partialSafe = partial.token_hash === digest(rawBeforeMfa) && partial.token_hash !== rawBeforeMfa && partial.mfa_verified_at === null;
    await tx`update private.admin_sessions set revoked_at = now() where id = ${partial.id}`;
    const [complete] = await tx`
      insert into private.admin_sessions (admin_user_id, token_hash, csrf_token_hash, mfa_verified_at, expires_at, absolute_expires_at, session_version)
      values (${adminId}, ${digest(rawAfterMfa)}, ${digest(csrf)}, now(), now()+interval '15 minutes', now()+interval '8 hours', ${admin.session_version})
      returning id, token_hash, mfa_verified_at
    `;
    const completeSafe = complete.token_hash === digest(rawAfterMfa) && complete.token_hash !== rawAfterMfa && complete.mfa_verified_at !== null && complete.token_hash !== partial.token_hash;
    const [revoked] = await tx`update private.admin_sessions set revoked_at = now() where id = ${complete.id} returning revoked_at`;
    const passed = partialSafe && completeSafe && revoked.revoked_at !== null;
    await tx`delete from private.admin_sessions where id in (${partial.id}, ${complete.id})`;
    return passed;
  });
}

async function verifyExistingAdmin(sql, admin) {
  const suppliedPassword = await passwordPrompt({ message: "Existing admin password:", mask: "*" });
  const options = { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1, outputLen: 32 };
  const wrongPasswordRejected = admin.password_hash && !(await verify(admin.password_hash, `${suppliedPassword}__wrong`, options));
  if (!wrongPasswordRejected || !(await verify(admin.password_hash, suppliedPassword, options))) throw new Error("Admin credential verification failed");
  const key = Buffer.from(process.env.DELIVERY_ENCRYPTION_KEY_V1 ?? "", "base64");
  if (key.length !== 32 || !admin.totp_secret_ciphertext || !admin.totp_secret_iv || !admin.totp_secret_auth_tag) throw new Error("Admin MFA secret is unavailable");
  const decipher = createDecipheriv("aes-256-gcm", key, admin.totp_secret_iv);
  decipher.setAuthTag(admin.totp_secret_auth_tag);
  const secret = Buffer.concat([decipher.update(admin.totp_secret_ciphertext), decipher.final()]).toString("utf8");
  const totp = new OTPAuth.TOTP({ issuer: "AccRe", label: admin.email, algorithm: "SHA1", digits: 6, period: 30, secret });
  const token = await input({ message: "Current 6-digit TOTP code:", validate: (value) => /^\d{6}$/.test(value.trim()) || "Enter exactly 6 digits" });
  const wrongTotpRejected = totp.validate({ token: "not-six-digits", window: 1 }) === null;
  if (!wrongTotpRejected || totp.validate({ token: token.trim(), window: 1 }) === null) throw new Error("Admin MFA verification failed");
  return verifySessionSecurity(sql, admin.id);
}

export async function bootstrapAdmin({ print = true } = {}) {
  loadLocalEnv();
  const urlValidation = validateRuntimeDatabaseUrl(process.env.DATABASE_URL);
  if (!urlValidation.ok) throw new Error(urlValidation.reason);
  const runtime = await checkRuntimeDatabase(process.env.DATABASE_URL, { print });
  if (!runtime.ok) throw new Error(runtime.message);
  const email = (process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase() || await input({ message: "Admin email:", validate: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) || "Enter a valid email" })).toLowerCase();
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, ssl: "require" });
  try {
    let [admin] = await sql`select id, email, password_hash, mfa_enabled, totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag from private.admin_users where lower(email) = lower(${email}) limit 1`;
    let password;
    let existingPassword;
    if (admin) {
      const reset = await confirm({ message: "This admin already exists. Reset its password?", default: false });
      if (reset) password = await readAdminPassword();
      else if (admin.mfa_enabled) {
        const authFlowVerified = await verifyExistingAdmin(sql, admin);
        if (print) console.log("Existing admin and MFA enrollment were preserved and verified.");
        return { ok: true, adminId: admin.id, mfaEnrolled: true, existing: true, authFlowVerified };
      } else existingPassword = await passwordPrompt({ message: "Existing admin password:", mask: "*" });
    } else password = await readAdminPassword();

    if (password) {
      const passwordHash = await hash(password, { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1, outputLen: 32 });
      [admin] = await sql.begin(async (tx) => {
        const [saved] = await tx`
          insert into private.admin_users (email, password_hash, role, is_active, mfa_enabled, password_changed_at, session_version)
          values (${email}, ${passwordHash}, 'ADMIN', true, false, now(), 1)
          on conflict (email) do update set password_hash = excluded.password_hash,
            password_changed_at = now(), session_version = private.admin_users.session_version + 1, updated_at = now()
          returning id, email, mfa_enabled
        `;
        await tx`update private.admin_sessions set revoked_at = now() where admin_user_id = ${saved.id} and revoked_at is null`;
        await tx`insert into private.audit_logs (event_type, actor_type, actor_id, outcome, metadata) values ('ADMIN_BOOTSTRAPPED', 'ADMIN', ${saved.id}, 'SUCCESS', '{}'::jsonb)`;
        return [saved];
      });
    }
    if (!admin) throw new Error("Admin bootstrap did not create an account");
    let mfaVerified = admin.mfa_enabled;
    if (!admin.mfa_enabled) mfaVerified = await enrollTotp(sql, admin);
    let passwordVerified = false;
    const passwordToVerify = password ?? existingPassword;
    if (passwordToVerify) {
      const [saved] = await sql`select password_hash from private.admin_users where id = ${admin.id}`;
      const options = { algorithm: 2, memoryCost: 65536, timeCost: 3, parallelism: 1, outputLen: 32 };
      passwordVerified = await verify(saved.password_hash, passwordToVerify, options)
        && !(await verify(saved.password_hash, `${passwordToVerify}__wrong`, options));
    }
    const sessionVerified = await verifySessionSecurity(sql, admin.id);
    updateEnvFile({}, { remove: ["ADMIN_BOOTSTRAP_EMAIL", "ADMIN_BOOTSTRAP_PASSWORD"] });
    delete process.env.ADMIN_BOOTSTRAP_EMAIL;
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
    if (print) console.log("Admin bootstrap and MFA enrollment passed.");
    return { ok: true, adminId: admin.id, mfaEnrolled: mfaVerified, existing: false, authFlowVerified: passwordVerified && mfaVerified && sessionVerified };
  } finally {
    await sql.end({ timeout: 1 }).catch(() => undefined);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await bootstrapAdmin(); }
  catch (error) { console.error(error instanceof Error ? error.message : "Admin bootstrap failed"); process.exitCode = 1; }
}
