import { NextResponse } from "next/server";
import { requireAdminApi, requireEmergencyServerSecret } from "@/lib/api-auth";
import { reconcileAndDispatchPayOSPayment as reconcilePayOSPaymentForOrder } from "@/lib/services/payment-reconciliation-service";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const emergencyError = requireEmergencyServerSecret(request);
  if (emergencyError) {
    const authError = await requireAdminApi(request, { permission: "finance.write", mutation: true });
    if (authError) return authError;
  }
  const { code } = await params;

  try {
    const result = await reconcilePayOSPaymentForOrder(code);
    const status = String(result.status ?? "");
    const needsReview = status === "PAYMENT_REVIEW";
    const paid = ["MATCHED", "DUPLICATE", "PAYMENT_REVIEW", "DA_THANH_TOAN", "CHO_XU_LY_THU_CONG", "DA_GIAO_HANG"].includes(status);
    return NextResponse.json({
      ok: true,
      data: result,
      message: needsReview
        ? "payOS đã ghi nhận tiền bất thường. Không giao hàng; xử lý tại trang Thanh toán."
        : paid ? "payOS đã xác nhận thanh toán" : "payOS chưa ghi nhận đủ tiền cho đơn này",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("admin payOS reconciliation failed", error);
    return NextResponse.json({ ok: false, message: "Không thể kiểm tra payOS lúc này" }, { status: 502 });
  }
}
