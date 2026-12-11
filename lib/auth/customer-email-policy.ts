export const CUSTOMER_EMAIL_TTL_SECONDS = 10 * 60;
export const CUSTOMER_EMAIL_MAX_ATTEMPTS = 5;
export const CUSTOMER_EMAIL_COOKIE = process.env.NODE_ENV === "production"
  ? "__Host-customer_email_verify" : "customer_email_verify";

export function customerEmailToken(request: Request) {
  const part = request.headers.get("cookie")?.split(";")
    .map(value => value.trim()).find(value => value.startsWith(`${CUSTOMER_EMAIL_COOKIE}=`));
  const token = part?.slice(CUSTOMER_EMAIL_COOKIE.length + 1) ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
}
