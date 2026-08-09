const SENSITIVE_KEY = /(password|passphrase|secret|token|credential|authorization|cookie|api[_-]?key|totp|csrf|delivery|raw[_-]?payload|payment[_-]?raw|card|bank)/i;

export function sanitizePath(value: string | null | undefined) {
  if (!value || value.length > 500) return null;
  try {
    const url = new URL(value, "http://tracking.local");
    const path = url.pathname.replace(/\/{2,}/g, "/");
    return path.startsWith("/") ? path.slice(0, 300) : null;
  } catch {
    return null;
  }
}

export function sanitizeReferrer(value: string | null | undefined) {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`.slice(0, 500);
  } catch {
    return null;
  }
}

export function sanitizeMetadata(
  value: Record<string, unknown> | undefined,
  allowedKeys?: ReadonlySet<string>,
) {
  const output: Record<string, unknown> = {};
  if (!value) return output;

  for (const [key, raw] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(key) || (allowedKeys && !allowedKeys.has(key))) continue;
    if (raw == null || typeof raw === "boolean" || typeof raw === "number") {
      output[key] = raw;
    } else if (typeof raw === "string") {
      output[key] = raw.slice(0, 300);
    } else if (Array.isArray(raw)) {
      output[key] = raw
        .filter((item) => typeof item === "string" || typeof item === "number" || typeof item === "boolean")
        .slice(0, 30)
        .map((item) => typeof item === "string" ? item.slice(0, 200) : item);
    } else if (typeof raw === "object") {
      output[key] = sanitizeMetadata(raw as Record<string, unknown>);
    }
  }
  return output;
}
