import "server-only";

export type LogLevel = "info" | "warn" | "error";

const SENSITIVE_KEYS = new Set([
  "password",
  "secret",
  "totp_secret",
  "totpinput",
  "code",
  "otp",
  "token",
  "raw_token",
  "device_token",
  "session_token",
  "csrf_token",
  "cookie",
  "authorization",
  "encryption_key",
  "database_url",
]);

function sanitizeValue(key: string, value: unknown): unknown {
  const lowerKey = key.toLowerCase();
  if (
    SENSITIVE_KEYS.has(lowerKey) ||
    lowerKey.includes("password") ||
    lowerKey.includes("secret") ||
    lowerKey.includes("token") ||
    lowerKey.includes("credential")
  ) {
    return "[REDACTED]";
  }

  if (typeof value === "string") {
    if (value.toLowerCase().startsWith("otpauth://") || value.toLowerCase().includes("secret=")) {
      return "[REDACTED_URI]";
    }
    // Truncate overly long strings
    if (value.length > 500) {
      return `${value.slice(0, 500)}...[TRUNCATED]`;
    }
    return value;
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      cleaned[k] = sanitizeValue(k, v);
    }
    return cleaned;
  }

  return value;
}

export function logStructured(level: LogLevel, event: string, details: Record<string, unknown> = {}) {
  const sanitizedDetails: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    sanitizedDetails[k] = sanitizeValue(k, v);
  }

  const logPayload = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...sanitizedDetails,
  };

  const output = JSON.stringify(logPayload);
  if (level === "error") {
    console.error(output);
  } else if (level === "warn") {
    console.warn(output);
  } else {
    console.log(output);
  }
}

export const appLogger = {
  authFailure(details: {
    actorType: "CUSTOMER" | "ADMIN" | "ANONYMOUS";
    identifier?: string | null;
    reason: string;
    ip?: string | null;
  }) {
    logStructured("warn", "AUTH_FAILURE", details);
  },

  otpRequestResult(details: {
    customerId: string;
    accountId?: string | null;
    outcome: string;
    ip?: string | null;
  }) {
    // Note: NEVER include generated OTP code in logs
    logStructured(details.outcome === "SUCCESS" ? "info" : "warn", "OTP_REQUEST_RESULT", details);
  },

  deviceRegistration(details: {
    customerId: string;
    result: "ENROLLED" | "LIMIT_REACHED" | "VERIFIED_EXISTING";
    deviceId?: string | null;
    ip?: string | null;
  }) {
    logStructured(details.result === "LIMIT_REACHED" ? "warn" : "info", "DEVICE_REGISTRATION", details);
  },

  capacityAllocationFailure(details: {
    customerId: string;
    accountId?: string | null;
    reason: string;
  }) {
    logStructured("warn", "CAPACITY_ALLOCATION_FAILURE", details);
  },

  databaseError(details: {
    category: "DB_READ_TIMEOUT" | "TRANSIENT_CONNECTION" | "CONSTRAINT_VIOLATION" | "GENERAL_ERROR";
    message: string;
  }) {
    logStructured("error", "DATABASE_ERROR", details);
  },
};
