import "server-only";
import * as OTPAuth from "otpauth";
import { withDatabaseReadRetry } from "@/lib/database";
import { decryptServerSecret } from "@/lib/security/crypto";
import { verifyPassword } from "@/lib/security/password";

type AdminAuthRow = {
  id: string;
  email: string;
  password_hash: string | null;
  role: string;
  session_version: number;
  mfa_enabled: boolean;
  totp_secret_ciphertext: Buffer | null;
  totp_secret_iv: Buffer | null;
  totp_secret_auth_tag: Buffer | null;
  totp_key_version: number | null;
};

export async function authenticateAdminPassword(email: string, password: string) {
  const [admin] = await withDatabaseReadRetry((sql) => sql<AdminAuthRow[]>`
    select id, email, password_hash, role, session_version, mfa_enabled,
      totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_key_version
    from private.admin_users
    where lower(email) = lower(${email}) and is_active = true
    limit 1
  `);
  if (!admin?.password_hash || !(await verifyPassword(admin.password_hash, password))) return null;
  return admin;
}

export function verifyAdminTotp(admin: AdminAuthRow, token: string) {
  if (!admin.mfa_enabled || !admin.totp_secret_ciphertext || !admin.totp_secret_iv || !admin.totp_secret_auth_tag || !admin.totp_key_version) return false;
  try {
    const secret = decryptServerSecret({
      ciphertext: admin.totp_secret_ciphertext,
      iv: admin.totp_secret_iv,
      authTag: admin.totp_secret_auth_tag,
      keyVersion: admin.totp_key_version,
    });
    const totp = new OTPAuth.TOTP({ issuer: "AccRe", label: admin.email, algorithm: "SHA1", digits: 6, period: 30, secret });
    return totp.validate({ token: token.replace(/\s/g, ""), window: 1 }) !== null;
  } catch {
    // A missing historical encryption key is an authentication failure, not
    // an unhandled server error. Recovery is handled by admin:reset-mfa.
    return false;
  }
}

export async function getAdminAuthRow(adminId: string) {
  const [admin] = await withDatabaseReadRetry((sql) => sql<AdminAuthRow[]>`
    select id, email, password_hash, role, session_version, mfa_enabled,
      totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_key_version
    from private.admin_users where id = ${adminId} and is_active = true
  `);
  return admin ?? null;
}
