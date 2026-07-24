"use client";

import { LoaderCircle, PackageCheck, RefreshCw, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import type { FulfillmentType, OrderStatus } from "@/types";

export function AdminFulfillmentActions({
  fulfillmentType,
  orderCode,
  paymentProvider,
  status,
}: {
  fulfillmentType: FulfillmentType;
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
  const isDeferredApiOrder = fulfillmentType === "API"
    && (status === "DA_THANH_TOAN" || status === "DANG_XU_LY" || status === "CHO_XU_LY_THU_CONG" || status === "LOI_API");
  const canDeliverManually = (fulfillmentType === "MANUAL"
    && (status === "DA_THANH_TOAN" || status === "DANG_XU_LY" || status === "CHO_XU_LY_THU_CONG" || status === "LOI_API"))
    || isDeferredApiOrder;
  const canQueueAutomatically = fulfillmentType === "API"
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

  return (
    <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
      {status === "CHO_THANH_TOAN" && paymentProvider === "PAYOS" ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-bold text-ink">Đơn đang chờ chuyển khoản</p>
            <p className="mt-1 text-sm text-slate-600">Kiểm tra trực tiếp với payOS, không xác nhận thủ công.</p>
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
            <p className="font-bold text-blue-900">Khách đã thanh toán, đơn đang chờ admin</p>
            <p className="mt-1 text-sm text-blue-800">Sau khi nạp ví và cập nhật số dư kho, đưa đơn trở lại hàng chờ giao tự động.</p>
          </div>
          <Button disabled={isPending} onClick={retryFulfillment}>
            <RotateCcw size={16} />
            Đã nạp ví, giao tự động
          </Button>
        </div>
      ) : null}

      {canDeliverManually ? (
        <div className="grid gap-3 rounded-md border border-amber-200 bg-amber-50 p-4">
          <div>
            <p className="font-bold text-amber-900">Giao trực tiếp qua hệ thống</p>
            <p className="mt-1 text-sm text-amber-800">Nhập tài khoản, mật khẩu, link kích hoạt hoặc hướng dẫn. Nội dung chỉ hiện cho khách của đơn này.</p>
          </div>
          <textarea
            className="min-h-32 w-full rounded-md border border-amber-300 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
            maxLength={10_000}
            onChange={(event) => setDeliveryContent(event.target.value)}
            placeholder={"Ví dụ:\nTài khoản: ...\nMật khẩu: ...\nHoặc link nhận sản phẩm: https://..."}
            value={deliveryContent}
          />
          <div className="flex justify-end">
            <Button disabled={savingDelivery || isPending} onClick={deliverManually}>
              {savingDelivery ? <LoaderCircle className="animate-spin" size={16} /> : <PackageCheck size={16} />}
              {savingDelivery ? "Đang giao..." : "Xác nhận giao cho khách"}
            </Button>
          </div>
        </div>
      ) : null}

      {status === "DANG_GOI_API" ? <p className="text-sm font-semibold text-blue-700">Hệ thống đang gọi API kho.</p> : null}
      {status === "DA_GIAO_HANG" ? <p className="text-sm font-semibold text-emerald-700">Đơn đã giao hàng.</p> : null}
      {message ? <p className="text-sm font-semibold text-slate-700">{message}</p> : null}
    </div>
  );
}
