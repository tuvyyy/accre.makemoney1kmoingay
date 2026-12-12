import type { PortalGrant } from "@/types/otp-portal";
import type { CustomerPlanStatus } from "@/lib/chatgpt-monitor/customer-plan-display";

export type CustomerOtpGrant = Pick<PortalGrant,
  "id" | "email" | "label" | "status" | "account_status" | "expires_at"
> & { assigned_at?: string; plus?: CustomerPlanStatus | null };

export function grantDisplay(grant: CustomerOtpGrant, now: number) {
  const expires = Date.parse(grant.expires_at);
  const remaining = expires - now;
  const deadline = Number.isFinite(expires)
    ? new Intl.DateTimeFormat("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit",
        year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
      }).format(new Date(expires))
    : null;
  if (grant.status !== "ACTIVE") return { label: "Đã thu hồi", tone: "muted", deadline } as const;
  if (grant.account_status !== "ACTIVE") return { label: "Tạm ngừng", tone: "muted", deadline } as const;
  if (!Number.isFinite(expires)) return { label: "Chưa có hạn dùng", tone: "muted", deadline } as const;
  if (remaining <= 0) return { label: "Đã hết hạn", tone: "expired", deadline } as const;
  if (grant.assigned_at && Date.parse(grant.assigned_at) > now) return { label: "Chưa tới ngày sử dụng", tone: "muted", deadline } as const;
  const days = Math.ceil(remaining / 86_400_000);
  return {
    label: remaining < 86_400_000 ? "Còn dưới 1 ngày" : `Còn ${days} ngày`,
    tone: days <= 3 ? "soon" : "active",
    deadline,
  } as const;
}
