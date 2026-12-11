export const PASSWORD_RESET_TTL_SECONDS = 10 * 60;
export const PASSWORD_RESET_MAX_ATTEMPTS = 5;
export const PASSWORD_RESET_COOKIE = process.env.NODE_ENV === "production"
  ? "__Host-password_reset" : "password_reset";

export function passwordResetToken(request: Request) {
  const part = request.headers.get("cookie")?.split(";")
    .map(value => value.trim()).find(value => value.startsWith(`${PASSWORD_RESET_COOKIE}=`));
  const token = part?.slice(PASSWORD_RESET_COOKIE.length + 1) ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
}
