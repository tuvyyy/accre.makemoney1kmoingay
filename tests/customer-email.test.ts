import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn(), close: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.createTransport } }));
import { sendCustomerEmailVerification } from "@/lib/auth/registration-email-delivery";
import { usableCustomerEmail } from "@/lib/auth/registration-email-policy";
import { customerEmailToken } from "@/lib/auth/customer-email-policy";
import { isStorefrontBlocked } from "@/lib/storefront-access";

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
});

describe("usableCustomerEmail", () => {
  it("treats empty and placeholder emails as missing", () => {
    for (const value of [null, undefined, "", "  ", "not-an-email", "x@accre.local", "x@example.invalid"]) {
      expect(usableCustomerEmail(value)).toBeNull();
    }
  });
  it("normalizes a real email", () => {
    expect(usableCustomerEmail("  Khach@Gmail.com ")).toBe("khach@gmail.com");
  });
});

describe("customer email verification cookie", () => {
  it("extracts only a valid 43-char opaque challenge token", () => {
    const token = "c".repeat(43);
    expect(customerEmailToken(new Request("https://example.com", { headers: { cookie: `a=b; customer_email_verify=${token}` } }))).toBe(token);
    for (const cookie of ["", "customer_email_verify=123456", "customer_email_verify=" + "a".repeat(44)]) {
      expect(customerEmailToken(new Request("https://example.com", { headers: { cookie } }))).toBe("");
    }
  });
});

describe("customer email verification delivery", () => {
  it("sends the 6-digit code with its own subject", async () => {
    vi.stubEnv("AUTH_EMAIL_FROM", "Shop <shop@gmail.com>");
    vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
    vi.stubEnv("SMTP_USER", "shop@gmail.com");
    vi.stubEnv("SMTP_PASS", "fake-app-password");
    await sendCustomerEmailVerification("customer@example.com", "123456", "verify-id");
    expect(mocks.sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: "customer@example.com",
      subject: "Mã xác thực email acc re",
      text: expect.stringContaining("OTP: 123456"),
    }));
  });
});

describe("storefront maintenance", () => {
  it("keeps the email endpoints reachable while the storefront is in maintenance", () => {
    for (const path of ["/api/auth/email", "/api/auth/email/code", "/api/auth/email/verify"]) {
      expect(isStorefrontBlocked(path)).toBe(false);
    }
  });
});
