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
    const remainingDays = Math.max(0, Math.ceil((eligibility.expiresAt.getTime() - Date.now()) / 86_400_000));
    return `Bảo hành đến ${new Intl.DateTimeFormat("vi-VN", { dateStyle: "short" }).format(eligibility.expiresAt)} · Còn ${remainingDays} ngày`;
  }
  if (eligibility.status === "ELIGIBLE") return "Còn bảo hành";
  if (eligibility.status === "EXPIRED") return "Đã hết thời hạn bảo hành";
  if (eligibility.status === "NO_WARRANTY") return "Sản phẩm không có bảo hành";
  if (eligibility.status === "MANUAL_REVIEW") return "Điều kiện bảo hành cần shop kiểm tra";
  if (eligibility.status === "NOT_DELIVERED") return "Đơn chưa được giao hàng";
  return "Đơn hàng không còn hiệu lực bảo hành";
}
