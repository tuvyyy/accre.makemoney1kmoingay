export function otpPortalEnabled() {
  return process.env.OTP_CUSTOMER_PORTAL_ENABLED !== "false";
}

export const OTP_DEVICE_COOKIE =
  process.env.NODE_ENV === "production" ? "__Host-otp_device" : "otp_device";
export const REMEMBER_CUSTOMER_SECONDS = 30 * 24 * 60 * 60;

export function normalizePhone(raw: string) {
  const phone = raw
    .trim()
    .replace(/[\s().-]/g, "")
    .replace(/^\+84/, "0");
  return /^0\d{9,10}$/.test(phone) ? phone : null;
}

export function normalizePortalLoginIdentifier(raw: string) {
  if (raw.length > 255) return null;
  const phone = normalizePhone(raw);
  if (phone) return phone;
  const email = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function grantIsUsable(
  grant: { status: string; expires_at: string; account_status: string; assigned_at?: string },
  now = Date.now(),
) {
  return (
    grant.status === "ACTIVE" &&
    grant.account_status === "ACTIVE" &&
    (grant.assigned_at === undefined || (Number.isFinite(Date.parse(grant.assigned_at)) && Date.parse(grant.assigned_at) <= now)) &&
    Number.isFinite(Date.parse(grant.expires_at)) &&
    Date.parse(grant.expires_at) > now
  );
}

export function portalDate(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function portalExpiryError(value: string, now = Date.now()) {
  const expires = Date.parse(value);
  if (!Number.isFinite(expires)) return "Ngày giờ hết hạn chưa hợp lệ.";
  if (expires <= now) {
    return `Hạn đã chọn (${portalDate(value)}) phải sau giờ hiện tại (${portalDate(new Date(now).toISOString())}), theo giờ Việt Nam (UTC+7).`;
  }
  return null;
}

export function portalDateTimeInput(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time + 7 * 3600000).toISOString().slice(0, 19) : "";
}

// One calendar month in Vietnam; Jan 31 becomes Feb 28/29, without losing time.
export function portalRenewalExpiry(expiresAt: string, now = Date.now()) {
  const base = Math.max(Date.parse(expiresAt), now);
  if (!Number.isFinite(base)) return "";
  const local = new Date(base + 7 * 3600000);
  const day = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
  local.setUTCDate(Math.min(day, lastDay));
  return new Date(local.getTime() - 7 * 3600000).toISOString();
}
