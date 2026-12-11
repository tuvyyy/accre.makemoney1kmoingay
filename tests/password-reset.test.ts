import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn(), close: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.createTransport } }));
import { sendPasswordResetEmail, RegistrationEmailUnavailable } from "@/lib/auth/registration-email-delivery";
import { passwordResetToken } from "@/lib/auth/password-reset-policy";

beforeEach(() => {
  vi.clearAllMocks();
  for (const name of ["AUTH_EMAIL_FROM", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "RESEND_API_KEY", "OTP_LOCAL_PREVIEW", "DATABASE_URL"]) {
    vi.stubEnv(name, "");
  }
  mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail, close: mocks.close });
  mocks.sendMail.mockResolvedValue({ accepted: ["customer@example.com"] });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("password reset cookie policy", () => {
  it("extracts only a valid 43-char opaque challenge token", () => {
    const token = "b".repeat(43);
    expect(passwordResetToken(new Request("https://example.com", { headers: { cookie: `other=x; password_reset=${token}` } }))).toBe(token);
    for (const cookie of ["", "password_reset=123456", "password_reset=abc%0A", "password_reset=" + "a".repeat(44)]) {
      expect(passwordResetToken(new Request("https://example.com", { headers: { cookie } }))).toBe("");
    }
  });
});

describe("password reset email delivery", () => {
  it("fails closed when mail delivery is not configured", async () => {
    await expect(sendPasswordResetEmail("customer@example.com", "654321", "reset-id")).rejects.toBeInstanceOf(RegistrationEmailUnavailable);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it("sends the 6-digit password reset OTP over authenticated TLS SMTP", async () => {
    vi.stubEnv("AUTH_EMAIL_FROM", "Shop <shop@gmail.com>");
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_USER", "shop@gmail.com");
    vi.stubEnv("SMTP_PASS", "fake-app-password");
    await sendPasswordResetEmail("customer@example.com", "654321", "reset-id");
    expect(mocks.sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: "customer@example.com",
      subject: "Mã đặt lại mật khẩu acc re",
      text: expect.stringContaining("OTP: 654321"),
    }));
    expect(mocks.close).toHaveBeenCalled();
  });

  it("uses password-reset idempotency scope with Resend", async () => {
    vi.stubEnv("AUTH_EMAIL_FROM", "shop@example.com");
    vi.stubEnv("RESEND_API_KEY", "fake-test-key");
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "email-id" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await sendPasswordResetEmail("customer@example.com", "654321", "reset-id");
    expect(fetch).toHaveBeenCalledWith("https://api.resend.com/emails", expect.objectContaining({
      headers: expect.objectContaining({ "Idempotency-Key": "password-reset/reset-id" }),
    }));
  });
});
