import "server-only";

export function localOtpSheetEnabled() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL || process.env.OTP_LOCAL_PREVIEW !== "true") return false;
  try {
    const url = new URL(process.env.DATABASE_URL || "");
    return ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && url.pathname === "/accre_otp_preview";
  } catch { return false; }
}
