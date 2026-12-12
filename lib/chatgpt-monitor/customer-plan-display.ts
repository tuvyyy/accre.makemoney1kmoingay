// Client-safe. Customers only see the last confirmed plan, never login/error details.
export type CustomerPlanStatus = {
  plan: "PLUS" | "PRO" | "FREE" | null;
  period_end: string | null;
  checked_at: string | null;
};

const vnDate = (value: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", ...options }).format(new Date(value));

export function customerPlanDisplay(status: CustomerPlanStatus | null | undefined, now: number) {
  const checked = Date.parse(status?.checked_at ?? "");
  if (!status?.plan || !Number.isFinite(checked)) return null;
  const end = Date.parse(status.period_end ?? "");
  const name = status.plan === "PRO" ? "Pro" : "Plus";
  // A passed renewal date is not proof of losing Plus; wait for the next check.
  const ended = Number.isFinite(end) && end <= now;
  const tone = status.plan === "FREE" ? "expired" : ended ? "muted" : "active";
  const label = tone === "expired" ? "Hết Plus"
    : tone === "muted" ? "Đang kiểm tra lại"
    : Number.isFinite(end) ? `${name} đến ${vnDate(end, { day: "2-digit", month: "2-digit", year: "numeric" })}` : `Còn ${name}`;
  return {
    label,
    tone,
    checked: `Kiểm tra ${vnDate(checked, { hour: "2-digit", minute: "2-digit", hour12: false })} ${vnDate(checked, { day: "2-digit", month: "2-digit", year: "numeric" }).slice(0, 5)}`,
  } as const;
}
