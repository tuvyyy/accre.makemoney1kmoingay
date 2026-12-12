import { describe, expect, it } from "vitest";
import { parseCredentialImport } from "@/lib/chatgpt-monitor/import";
import { isPlanLost, parseEntitlement, parsePlanEvidence } from "@/lib/chatgpt-monitor/plan-evidence";
import { isTrustedLoginUrl } from "@/lib/chatgpt-monitor/browser-check";

describe("ChatGPT batch credentials", () => {
  it("preserves password whitespace and supports tab-delimited pipes", () => {
    const rows = parseCredentialImport(" One@example.invalid | space pass \r\ntwo@example.invalid\tpass|word\tJBSWY3DPEHPK3PXP\n");
    expect(rows[0]).toMatchObject({ email: "one@example.invalid", password: " space pass " });
    expect(rows[1]).toMatchObject({ password: "pass|word", totpInput: "JBSWY3DPEHPK3PXP" });
  });
  it("rejects duplicates, malformed rows, empty passwords and excessive batches without echoing secrets", () => {
    for (const input of ["bad|private-password", "one@example.invalid|", "one@example.invalid|secret\nONE@example.invalid|secret", Array(501).fill("a@example.invalid|secret").join("\n")]) {
      expect(() => parseCredentialImport(input)).toThrow();
      try { parseCredentialImport(input); } catch (error) { expect(String(error)).not.toContain("private-password"); }
    }
  });
});

describe("subscription evidence", () => {
  const email = "one@example.invalid";
  it("reads explicit current plans and distinguishes renewal from expiry", () => {
    expect(parsePlanEvidence(`${email}\nYour plan\nChatGPT Plus\nYour plan renews on November 20, 2026`, email)).toEqual({ plan: "PLUS", periodEnd: "2026-11-20T00:00:00.000Z", periodKind: "RENEWAL" });
    expect(parsePlanEvidence(`${email}\nCurrent plan: Pro\nExpires on 2026-11-21`, email)).toMatchObject({ plan: "PRO", periodKind: "EXPIRY" });
    expect(parsePlanEvidence(`${email}\nFree\nYour current plan`, email)?.plan).toBe("FREE");
  });
  it("supports the documented Account paid-plan confirmation", () => {
    expect(parsePlanEvidence(`${email}\nAccount\nChatGPT Pro\nManage\nThanks for subscribing to ChatGPT Pro! Your Pro plan includes:\nEverything in Plus\nPayment`, email)).toEqual({ plan: "PRO", periodEnd: null, periodKind: null });
  });
  it("does not confuse upgrade offers, login failures or token expiry with the current plan", () => {
    for (const text of ["Upgrade to Plus\nFree\nPlus\nPro", "ChatGPT Plus\nUpgrade", "Log in\nUnauthorized", "Verify you are human", "Current plan: Plus\nCurrent plan: Free", "Subscription expires 1763596800"]) {
      expect(parsePlanEvidence(`${email}\n${text}`, email)).toBeNull();
    }
    expect(parsePlanEvidence(`other@example.invalid\nCurrent plan: Plus`, email)).toBeNull();
  });
  it("does not invent an expiry date or report initial Free as a lost subscription", () => {
    expect(parsePlanEvidence(`${email}\nCurrent plan: Plus\nToken expires on 2026-11-21`, email)?.periodEnd).toBeNull();
    expect(isPlanLost(null, "FREE")).toBe(false);
    expect(isPlanLost("PLUS", "FREE")).toBe(true);
    expect(isPlanLost("PRO", "FREE")).toBe(true);
    expect(isPlanLost("PLUS", "ERROR")).toBe(false);
  });
  it("never fills credentials on an unexpected domain", () => {
    expect(isTrustedLoginUrl("https://auth.openai.com/log-in/password")).toBe(true);
    for (const url of ["https://chatgpt.com.attacker.invalid", "http://auth.openai.com", "https://openai.com.attacker.invalid", "https://accounts.google.com"]) expect(isTrustedLoginUrl(url)).toBe(false);
  });
});

describe("account entitlement JSON", () => {
  const email = "one@example.invalid";
  const wrap = (account: Record<string, unknown>, entitlement: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    ({ email, accounts: { accounts: { default: { account: { structure: "personal", ...account }, entitlement, ...extra } } } });
  it("reads Plus with its billing end date", () => {
    expect(parseEntitlement(wrap({ plan_type: "plus" }, { has_active_subscription: true, subscription_plan: "chatgptplusplan", expires_at: "2027-01-12T10:00:00+00:00" },
      { last_active_subscription: { will_renew: true } }), email))
      .toEqual({ plan: "PLUS", periodEnd: "2027-01-12T10:00:00.000Z", periodKind: "RENEWAL" });
    expect(parseEntitlement(wrap({ plan_type: "plus" }, { has_active_subscription: true, expires_at: "2027-01-12T10:00:00Z" },
      { last_active_subscription: { will_renew: false } }), email)?.periodKind).toBe("EXPIRY");
    expect(parseEntitlement(wrap({ plan_type: "pro" }, { has_active_subscription: true }), email)).toEqual({ plan: "PRO", periodEnd: null, periodKind: null });
  });
  it("reads Free and ignores leftover dates", () => {
    expect(parseEntitlement(wrap({ plan_type: "free" }, { has_active_subscription: false, expires_at: "2026-01-01T00:00:00Z" }), email))
      .toEqual({ plan: "FREE", periodEnd: null, periodKind: null });
  });
  it("fails closed on another email, team plans or unknown shapes", () => {
    const plus = wrap({ plan_type: "plus" }, { has_active_subscription: true });
    expect(parseEntitlement({ ...plus, email: "other@example.invalid" }, email)).toBeNull();
    expect(parseEntitlement(wrap({ plan_type: "team" }, { has_active_subscription: true }), email)).toBeNull();
    expect(parseEntitlement(wrap({ plan_type: "plus" }, {}), email)).toBeNull();
    expect(parseEntitlement(null, email)).toBeNull();
    expect(parseEntitlement({ email, accounts: null }, email)).toBeNull();
  });
});
