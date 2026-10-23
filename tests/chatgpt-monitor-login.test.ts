import { describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { login } from "@/lib/chatgpt-monitor/browser-check";
import type { MonitorJob } from "@/lib/chatgpt-monitor/service";
import type { LoginDiagnostics } from "@/lib/chatgpt-monitor/types";

function fixture(mode: "success" | "missing" | "rejected" | "captcha" | "blocked") {
  let state = mode === "captcha" ? "captcha" : "guest";
  const filled: string[] = [];
  const navigations: string[] = [];
  const roleName = (name: RegExp) => {
    const available = state === "guest" && mode !== "missing" ? ["Log in"] : state === "signed-in" ? ["Open profile menu"] : [];
    return available.find((value) => name.test(value));
  };
  const loc = (isVisible: () => boolean, click: () => void = () => {}, fill: (value: string) => void = () => {}) => {
    const value = { first: () => value, isVisible: async () => isVisible(), click: async () => click(), fill: async (text: string) => fill(text),
      innerText: async () => state === "captcha" ? "Verify you are human" : state === "rejected" ? "Wrong email or password" : state === "totp" ? "Enter the code from your authenticator app" : "Welcome" };
    return value;
  };
  const page = {
    goto: async (url: string) => { navigations.push(url); return { status: () => mode === "blocked" ? 403 : 200 }; }, waitForLoadState: async () => {}, waitForTimeout: async () => {},
    url: () => ["guest", "signed-in", "captcha"].includes(state) ? "https://chatgpt.com/" : "https://auth.openai.com/log-in",
    getByRole: (_role: string, options: { name: RegExp }) => loc(() => Boolean(roleName(options.name)), () => { state = "email"; }),
    locator: (selector: string) => {
      if (selector === "body") return loc(() => true);
      if (selector.includes("challenges.cloudflare.com")) return loc(() => state === "captcha");
      // Reproduces a text email input with name=email, not type=email or name=username.
      if (selector.includes('input[name="email"]')) return loc(() => state === "email", undefined, () => { filled.push("email"); });
      if (selector.includes('input[type="password"]')) return loc(() => ["password", "rejected"].includes(state), undefined, () => { filled.push("password"); });
      if (selector.includes('input[autocomplete="one-time-code"]')) return loc(() => state === "totp", undefined, () => { filled.push("totp"); });
      if (selector === 'button[type="submit"]') return loc(() => ["email", "password", "totp"].includes(state), () => {
        state = state === "email" ? "password" : state === "password" ? mode === "rejected" ? "rejected" : "totp" : "signed-in";
      });
      return loc(() => false);
    },
  };
  const diagnostics: LoginDiagnostics = { stage: "START", reason: "IN_PROGRESS", emailEntered: false, passwordEntered: false, totpEntered: false,
    emailVisible: false, passwordVisible: false, otpVisible: false, loginVisible: false };
  const job: MonitorJob = { accountId: "test", revision: "test", leaseToken: "test", email: "sample@example.invalid", password: "sample-pass", storageState: undefined,
    totp: { secret: "JBSWY3DPEHPK3PXP", algorithm: "SHA1", digits: 6, period: 30 } };
  return { page: page as unknown as Page, diagnostics, job, filled, navigations };
}

describe("ChatGPT login flow diagnostics", () => {
  it("handles a named text email input, password and authenticator challenge", async () => {
    const { page, job, diagnostics, filled } = fixture("success");
    expect(await login(page, job, diagnostics)).toBe("OK");
    expect(filled).toEqual(["email", "password", "totp"]);
    expect(diagnostics).toMatchObject({ stage: "SIGNED_IN", emailEntered: true, passwordEntered: true, totpEntered: true });
    expect(JSON.stringify(diagnostics)).not.toContain(job.password);
    expect(JSON.stringify(diagnostics)).not.toContain(job.email);
  });
  it("distinguishes an unrecognized login form from an explicit rejection", async () => {
    for (const mode of ["missing", "rejected"] as const) {
      const { page, job, diagnostics } = fixture(mode);
      expect(await login(page, job, diagnostics)).toBe(mode === "missing" ? "LOGIN_PAGE_UNAVAILABLE" : "LOGIN_FAILED");
      expect(diagnostics.reason).toBe(mode === "missing" ? "FORM_NOT_COMPLETED" : "REJECTED");
      if (mode === "missing") expect(diagnostics.passwordEntered).toBe(false);
    }
  });
  it("stops at a human verification challenge without entering credentials", async () => {
    const { page, job, diagnostics, filled } = fixture("captcha");
    expect(await login(page, job, diagnostics)).toBe("VERIFICATION_REQUIRED");
    expect(filled).toEqual([]);
    expect(diagnostics.reason).toBe("VERIFICATION_REQUIRED");
  });
  it("stops on an access denied response without changing routes or entering credentials", async () => {
    const { page, job, diagnostics, filled, navigations } = fixture("blocked");
    expect(await login(page, job, diagnostics)).toBe("LOGIN_PAGE_UNAVAILABLE");
    expect(diagnostics).toMatchObject({ reason: "HTTP_REJECTED", initialHttpStatus: 403 });
    expect(filled).toEqual([]);
    expect(navigations).toEqual(["https://chatgpt.com/"]);
  });
});
