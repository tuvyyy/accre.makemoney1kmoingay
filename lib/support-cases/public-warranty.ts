import { evaluateWarrantyEligibility } from "@/lib/services/warranty-eligibility";
import type { PublicOrder, WarrantyEligibility } from "@/types";

export function evaluatePublicOrderWarranty(order: PublicOrder): WarrantyEligibility {
  return evaluateWarrantyEligibility({
    order,
    fulfillmentRecord: order.delivered_at ? {
      delivered_at: order.delivered_at,
      warranty_policy_snapshot: order.warranty_policy_snapshot,
    } : null,
  });
}

export function publicWarrantySummary(eligibility: WarrantyEligibility) {
  if (eligibility.status === "ELIGIBLE" && eligibility.expiresAt) {
    const remaining = eligibility.expiresAt.getTime() - Date.now();
    if (remaining < 0) return "Đã hết thời hạn bảo hành";
    const until = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(eligibility.expiresAt);
    const time = remaining < 3_600_000 ? `${Math.ceil(remaining / 60_000)} phút`
      : remaining <= 86_400_000 ? `${Math.ceil(remaining / 3_600_000)} giờ` : `${Math.ceil(remaining / 86_400_000)} ngày`;
    return `${remaining <= 86_400_000 ? "Sắp hết hạn" : "Còn bảo hành"} · Còn ${time} · Đến ${until}`;
  }
  if (eligibility.status === "ELIGIBLE") return "Còn bảo hành";
  if (eligibility.status === "EXPIRED") return "Đã hết thời hạn bảo hành";
  if (eligibility.status === "NO_WARRANTY") return "Sản phẩm không có bảo hành";
  if (eligibility.status === "MANUAL_REVIEW") return "Điều kiện bảo hành cần shop kiểm tra";
  if (eligibility.status === "NOT_DELIVERED") return "Đơn chưa được giao hàng";
  return "Đơn hàng không còn hiệu lực bảo hành";
}
