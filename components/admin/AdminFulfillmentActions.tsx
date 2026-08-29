"use client";

import { AlertTriangle, LoaderCircle, PackageCheck, RefreshCw, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { getManualDeliveryBlock } from "@/lib/manual-delivery-safety";
import type { FulfillmentJobStatus, FulfillmentType, OrderStatus } from "@/types";

export function AdminFulfillmentActions({
  fulfillmentType,
  fulfillmentStatus,
  orderCode,
  paymentProvider,
  status,
}: {
  fulfillmentType: FulfillmentType;
  fulfillmentStatus?: FulfillmentJobStatus | null;
  orderCode: string;
  paymentProvider: string | null;
  status: OrderStatus;
}) {
  const router = useRouter();
  const [deliveryContent, setDeliveryContent] = useState("");
  const [message, setMessage] = useState("");
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [isPending, startTransition] = useTransition();
  const manualDeliveryBlock = getManualDeliveryBlock(fulfillmentStatus);
  const isDeferredAutomaticOrder = (fulfillmentType === "API" || fulfillmentType === "LOCAL_INVENTORY")
    && (status === "DA_THANH_TOAN" || status === "DANG_XU_LY" || status === "CHO_XU_LY_THU_CONG" || status === "LOI_API");
  const canDeliverManually = !manualDeliveryBlock && ((fulfillmentType === "MANUAL"
    && (status === "DA_THANH_TOAN" || status === "DANG_XU_LY" || status === "CHO_XU_LY_THU_CONG" || status === "LOI_API"))
    || isDeferredAutomaticOrder);
  const canQueueAutomatically = !manualDeliveryBlock && fulfillmentType === "API"
    && (status === "DA_THANH_TOAN" || status === "CHO_XU_LY_THU_CONG" || status === "LOI_API");

  function refreshPage() {
    startTransition(() => router.refresh());
  }

  async function retryFulfillment() {
    setMessage("");
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/retry-fulfillment`, {
      headers: csrfHeader("admin_csrf"),
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    setMessage(payload.result?.message ?? payload.message ?? "Đã gửi yêu cầu giao hàng");
    if (response.ok && payload.ok !== false) refreshPage();
  }

  async function reconcilePayment() {
    setCheckingPayment(true);
    setMessage("");
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/reconcile-payment`, {
      headers: csrfHeader("admin_csrf"),
      method: "POST",
    });
    const payload = await response.json().catch(() => ({}));
    setCheckingPayment(false);
    setMessage(payload.message ?? (response.ok ? "Đã kiểm tra thanh toán" : "Không thể kiểm tra thanh toán"));
    if (response.ok) refreshPage();
  }

  async function deliverManually() {
    if (!deliveryContent.trim()) {
      setMessage("Vui lòng nhập tài khoản, link hoặc nội dung cần giao cho khách.");
      return;
    }
    setSavingDelivery(true);
    setMessage("");
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/delivery`, {
      body: JSON.stringify({ content: deliveryContent.trim() }),
      headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
      method: "PUT",
    });
    const payload = await response.json().catch(() => ({}));
    setSavingDelivery(false);
    setMessage(payload.message ?? (response.ok ? "Đã giao hàng cho khách" : "Không thể giao hàng"));
    if (response.ok) {
      setDeliveryContent("");
      refreshPage();
    }
  }

  const manualDelivery = <div className="grid gap-3">
    <div><p className="font-bold text-ink">Nội dung giao cho khách</p><p className="mt-1 text-sm text-slate-600">Nhập tài khoản, mật khẩu, link kích hoạt hoặc hướng dẫn. Nội dung chỉ hiện cho khách của đơn này.</p></div>
    <textarea
      className="min-h-32 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      maxLength={10_000}
      onChange={(event) => setDeliveryContent(event.target.value)}
      placeholder={"Ví dụ:\nTài khoản: ...\nMật khẩu: ...\nHoặc link nhận sản phẩm: https://..."}
      value={deliveryContent}
    />
    <div className="flex justify-end"><Button disabled={savingDelivery || isPending} onClick={deliverManually}>{savingDelivery ? <LoaderCircle className="animate-spin" size={16} /> : <PackageCheck size={16} />}{savingDelivery ? "Đang giao..." : "Xác nhận đã giao"}</Button></div>
  </div>;

  return (
    <div className="grid gap-4">
      {status === "CHO_THANH_TOAN" && paymentProvider === "PAYOS" ? (
        <div className="flex flex-col gap-3 rounded-md border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-bold text-ink">Đơn đang chờ chuyển khoản</p>
            <p className="mt-1 text-sm text-slate-600">Chỉ bấm kiểm tra nếu khách báo đã thanh toán.</p>
          </div>
          <Button disabled={checkingPayment || isPending} onClick={reconcilePayment} variant="secondary">
            <RefreshCw className={checkingPayment ? "animate-spin" : ""} size={16} />
            {checkingPayment ? "Đang kiểm tra..." : "Kiểm tra thanh toán payOS"}
          </Button>
        </div>
      ) : null}

      {canQueueAutomatically ? (
        <div className="flex flex-col gap-3 rounded-md border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-blue-600">Khuyên dùng</p>
            <p className="mt-1 font-bold text-blue-950">Giao tự động từ nguồn</p>
            <p className="mt-1 text-sm text-blue-800">Dùng khi nguồn đã hoạt động và có đủ số dư.</p>
          </div>
          <Button disabled={isPending} onClick={retryFulfillment}>
            <RotateCcw size={16} />
            Đưa vào hàng chờ giao
          </Button>
        </div>
      ) : null}

      {manualDeliveryBlock ? (
        <div className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <div><p className="font-bold">Tạm khóa giao thủ công</p><p className="mt-1 text-sm text-amber-800">{manualDeliveryBlock.message}</p></div>
        </div>
      ) : null}

      {canDeliverManually ? (fulfillmentType === "MANUAL" ? <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-4">{manualDelivery}</div> : <details className="group rounded-md border border-slate-200 bg-slate-50"><summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-600"><span className="flex-1">Hoặc giao thủ công nếu nguồn không thể xử lý</span><span className="text-xs text-slate-400 group-open:hidden">Mở</span><span className="hidden text-xs text-slate-400 group-open:inline">Đóng</span></summary><div className="border-t border-slate-200 bg-white p-4">{manualDelivery}</div></details>) : null}

      {status === "DANG_GOI_API" ? <p className="rounded-md bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">Hệ thống đang gọi API nguồn, chưa cần thao tác.</p> : null}
      {status === "DA_GIAO_HANG" ? <p className="rounded-md bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">Đơn đã giao thành công, không còn việc cần xử lý.</p> : null}
      {status === "DA_HUY" || status === "DA_HOAN_TIEN" ? <p className="rounded-md bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-600">Đơn đã kết thúc, không thể giao thêm.</p> : null}
      {message ? <p className="rounded-md border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700">{message}</p> : null}
    </div>
  );
}
