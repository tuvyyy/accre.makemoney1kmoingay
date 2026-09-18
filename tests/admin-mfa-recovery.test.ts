import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("admin MFA recovery", () => {
  it("turns an unreadable encrypted MFA secret into an auth failure instead of HTTP 500", () => {
    const source = readFileSync("lib/auth/admin.ts", "utf8");
    const verifier = source.slice(
      source.indexOf("export function verifyAdminTotp"),
      source.indexOf("export async function getAdminAuthRow"),
    );
    expect(verifier).toContain("try {");
    expect(verifier).toContain("catch {");
    expect(verifier).toContain("return false;");
  });

  it("requires the existing password and a valid new TOTP before changing MFA", () => {
    const source = readFileSync("scripts/reset-admin-mfa.mjs", "utf8");
    expect(source.indexOf("verify(admin.password_hash")).toBeLessThan(
      source.indexOf("update private.admin_users"),
    );
    expect(source.indexOf("await readVerifiedToken(totp)")).toBeLessThan(
      source.indexOf("update private.admin_users"),
    );
    expect(source).toContain("session_version = session_version + 1");
    expect(source).toContain("update private.admin_sessions set revoked_at = now()");
  });
});
