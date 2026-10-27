import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn(), close: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.createTransport } }));
import { sendRegistrationEmail, RegistrationEmailUnavailable } from "@/lib/auth/registration-email-delivery";
import { normalizeRegistrationEmail, registrationEmailToken } from "@/lib/auth/registration-email-policy";

beforeEach(() => {
  vi.clearAllMocks();
  for (const name of ["AUTH_EMAIL_FROM", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "RESEND_API_KEY", "OTP_LOCAL_PREVIEW", "DATABASE_URL"])
    vi.stubEnv(name, "");
  mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail, close: mocks.close });
  mocks.sendMail.mockResolvedValue({ accepted: ["customer@example.com"] });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("registration email inputs", () => {
  it("normalizes an email without accepting header injection or oversized inputs", () => {
    expect(normalizeRegistrationEmail("  Customer+Shop@Example.COM ")).toBe("customer+shop@example.com");
    for (const value of [undefined, "", "missing-at", "a@local", "a@example.com\r\nBcc: victim@example.com", "x".repeat(250) + "@example.com"])
      expect(normalizeRegistrationEmail(value)).toBeNull();
  });
  it("requires an opaque browser challenge cookie", () => {
    const token = "a".repeat(43);
    expect(registrationEmailToken(new Request("https://example.com", { headers: { cookie: `other=x; registration_email=${token}` } }))).toBe(token);
    for (const cookie of ["", "registration_email=123456", "registration_email=abc%0A"])
      expect(registrationEmailToken(new Request("https://example.com", { headers: { cookie } }))).toBe("");
  });
});

describe("registration email delivery", () => {
  it("fails closed when mail delivery is not configured", async () => {
    await expect(sendRegistrationEmail("customer@example.com", "123456", "delivery-id")).rejects.toBeInstanceOf(RegistrationEmailUnavailable);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
  it("sends the code through authenticated TLS SMTP with bounded timeouts", async () => {
    vi.stubEnv("AUTH_EMAIL_FROM", "Shop <shop@gmail.com>");
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_USER", "shop@gmail.com");
    vi.stubEnv("SMTP_PASS", "fake-app-password");
    await sendRegistrationEmail("customer@example.com", "123456", "delivery-id");
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: "smtp.gmail.com", port: 465, secure: true, requireTLS: true,
      auth: { user: "shop@gmail.com", pass: "fake-app-password" },
      disableFileAccess: true, disableUrlAccess: true,
    }));
    expect(mocks.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "customer@example.com", text: expect.stringContaining("OTP: 123456") }));
    expect(mocks.close).toHaveBeenCalled();
  });
  it("uses STARTTLS for port 587", async () => {
    vi.stubEnv("AUTH_EMAIL_FROM", "shop@example.com"); vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_PORT", "587"); vi.stubEnv("SMTP_USER", "user"); vi.stubEnv("SMTP_PASS", "pass");
    await sendRegistrationEmail("customer@example.com", "123456", "id");
    expect(mocks.createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: false, requireTLS: true }));
  });
  it("does not expose SMTP error details", async () => {
    vi.stubEnv("AUTH_EMAIL_FROM", "shop@example.com"); vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_USER", "user"); vi.stubEnv("SMTP_PASS", "fake-secret");
    mocks.sendMail.mockRejectedValue(new Error("credentials fake-secret OTP 123456"));
    await expect(sendRegistrationEmail("customer@example.com", "123456", "id")).rejects.toThrow("Chưa gửi được email xác thực.");
    expect(mocks.close).toHaveBeenCalled();
  });
  it("never enables the unauthenticated fixture transport in production", async () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("AUTH_EMAIL_FROM", "shop@preview.invalid");
    vi.stubEnv("SMTP_HOST", "127.0.0.1"); vi.stubEnv("OTP_LOCAL_PREVIEW", "true");
    vi.stubEnv("DATABASE_URL", "postgres://user:fake@127.0.0.1/accre_otp_preview");
    await expect(sendRegistrationEmail("customer@example.com", "123456", "id")).rejects.toBeInstanceOf(RegistrationEmailUnavailable);
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });
  it("supports the existing Resend provider without SMTP credentials", async () => {
    vi.stubEnv("AUTH_EMAIL_FROM", "shop@example.com"); vi.stubEnv("RESEND_API_KEY", "fake-test-key");
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "email-id" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await sendRegistrationEmail("customer@example.com", "123456", "delivery-id");
    expect(fetch).toHaveBeenCalledWith("https://api.resend.com/emails", expect.objectContaining({
      headers: expect.objectContaining({ "Idempotency-Key": "registration/delivery-id" }),
      body: expect.stringContaining('"to":["customer@example.com"]'),
    }));
  });
});
