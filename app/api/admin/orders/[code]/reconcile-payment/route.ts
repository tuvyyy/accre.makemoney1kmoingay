import { NextResponse } from "next/server";
import { requireAdminApi, requireEmergencyServerSecret } from "@/lib/api-auth";
import { reconcilePayOSPaymentForOrder } from "@/lib/payments/payos-service";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const emergencyError = requireEmergencyServerSecret(request);
  if (emergencyError) {
    const authError = await requireAdminApi(request, { mutation: true });
    if (authError) return authError;
  }
  const { code } = await params;

  try {
    const result = await reconcilePayOSPaymentForOrder(code);
    const status = String(result.status ?? "");
    const paid = ["MATCHED", "DUPLICATE", "DA_THANH_TOAN", "CHO_XU_LY_THU_CONG", "DA_GIAO_HANG"].includes(status);
    return NextResponse.json({
      ok: true,
      data: result,
      message: paid ? "payOS đã xác nhận thanh toán" : "payOS chưa ghi nhận đủ tiền cho đơn này",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("admin payOS reconciliation failed", error);
    return NextResponse.json({ ok: false, message: "Không thể kiểm tra payOS lúc này" }, { status: 502 });
  }
}
