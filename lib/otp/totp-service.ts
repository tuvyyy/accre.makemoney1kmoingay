import "server-only";
import * as OTPAuth from "otpauth";

export type ParsedTotp = {
  secretBase32: string;
  algorithm: string;
  digits: number;
  period: number;
  label?: string;
  issuer?: string;
};

export type GenerateOtpResult = {
  code: string;
  secondsRemaining: number;
};

/**
 * Cleans a Base32 string (removes whitespace, dashes, uppercase).
 */
export function cleanBase32(secret: string): string {
  return secret.replace(/[\s-]+/g, "").toUpperCase();
}

/**
 * Validates whether a string is a valid Base32 string.
 */
export function isValidBase32(secret: string): boolean {
  const cleaned = cleanBase32(secret);
  if (!cleaned || cleaned.length < 8) return false;
  return /^[A-Z2-7]+=*$/.test(cleaned);
}

/**
 * Parses either an otpauth:// URL or a raw Base32 secret.
 * Preserves algorithm, digits, period, and label/issuer if present in URI.
 */
export function parseTotpInput(input: string): ParsedTotp {
  if (typeof input !== "string" || !input.trim()) {
    throw new Error("TOTP input is empty");
  }

  const trimmed = input.trim();

  if (trimmed.toLowerCase().startsWith("otpauth://")) {
    try {
      const parsed = OTPAuth.URI.parse(trimmed);
      if (!(parsed instanceof OTPAuth.TOTP)) {
        throw new Error("URI must be a TOTP uri (not HOTP)");
      }

      const secretBase32 = parsed.secret.base32;
      if (!isValidBase32(secretBase32)) {
        throw new Error("Invalid Base32 secret extracted from otpauth URI");
      }

      return {
        secretBase32,
        algorithm: (parsed.algorithm || "SHA1").toUpperCase(),
        digits: parsed.digits || 6,
        period: parsed.period || 30,
        label: parsed.label,
        issuer: parsed.issuer,
      };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "Malformed URI";
      const sanitized = rawMsg.replace(/secret=[^&\s]+/gi, "secret=[REDACTED]");
      throw new Error(`Failed to parse otpauth URI: ${sanitized}`);
    }
  }

  // Raw secret string
  const cleaned = cleanBase32(trimmed);
  if (!isValidBase32(cleaned)) {
    throw new Error("Invalid Base32 TOTP secret");
  }

  return {
    secretBase32: cleaned,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
  };
}

/**
 * Generates current OTP code and seconds remaining based on secret and options.
 */
export function generateTotpCode(
  secretBase32: string,
  options: {
    algorithm?: string;
    digits?: number;
    period?: number;
    timestamp?: number;
  } = {},
): GenerateOtpResult {
  const cleaned = cleanBase32(secretBase32);
  const algorithm = (options.algorithm || "SHA1").toUpperCase();
  const digits = options.digits || 6;
  const period = options.period || 30;
  const now = options.timestamp ?? Date.now();

  const totp = new OTPAuth.TOTP({
    secret: OTPAuth.Secret.fromBase32(cleaned),
    algorithm,
    digits,
    period,
  });

  const code = totp.generate({ timestamp: now });
  const nowSec = Math.floor(now / 1000);
  const secondsRemaining = period - (nowSec % period);

  return {
    code,
    secondsRemaining: secondsRemaining === 0 ? period : secondsRemaining,
  };
}
