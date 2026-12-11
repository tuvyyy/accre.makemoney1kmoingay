export const REGISTRATION_EMAIL_TTL_SECONDS = 10 * 60;
export const REGISTRATION_EMAIL_MAX_ATTEMPTS = 5;
export const REGISTRATION_EMAIL_COOKIE = process.env.NODE_ENV === "production"
  ? "__Host-registration_email" : "registration_email";

export function normalizeRegistrationEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)
    ? email : null;
}

/** A stored customer email that can actually receive mail (not empty or a placeholder). */
export function usableCustomerEmail(value: unknown): string | null {
  const email = normalizeRegistrationEmail(value);
  return email && !email.endsWith(".local") && !email.endsWith(".invalid") ? email : null;
}

export function registrationEmailToken(request: Request) {
  const part = request.headers.get("cookie")?.split(";")
    .map(value => value.trim()).find(value => value.startsWith(`${REGISTRATION_EMAIL_COOKIE}=`));
  const token = part?.slice(REGISTRATION_EMAIL_COOKIE.length + 1) ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
}
