"use client";

import { AlertTriangle, CheckCircle2, LoaderCircle, PackageCheck, RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { getManualDeliveryBlock } from "@/lib/manual-delivery-safety";
import type { FulfillmentJob, FulfillmentJobStatus, FulfillmentType, OrderStatus } from "@/types";

type ReconciliationOutcome = "CONFIRMED_NOT_CREATED" | "CONFIRMED_DELIVERED";

export function AdminFulfillmentActions({
  fulfillmentJob,
  fulfillmentType,
  fulfillmentStatus,
  orderCode,
  quantity = 1,
  paymentProvider,
  paymentReviewRequired = false,
  status,
}: {
  fulfillmentJob?: FulfillmentJob | null;
  fulfillmentType: FulfillmentType;
  fulfillmentStatus?: FulfillmentJobStatus | null;
  orderCode: string;
  quantity?: number;
  paymentProvider: string | null;
  paymentReviewRequired?: boolean;
  status: OrderStatus;
}) {
  const router = useRouter();
  const [deliveryContent, setDeliveryContent] = useState("");
  const [message, setMessage] = useState("");
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [deliveredOrderCode, setDeliveredOrderCode] = useState<string | null>(null);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [reconciliationReason, setReconciliationReason] = useState("");
  const [reconciliationDelivery, setReconciliationDelivery] = useState("");
  const [reconciliationProviderOrderId, setReconciliationProviderOrderId] = useState(fulfillmentJob?.provider_order_id ?? "");
  const [reconcilingOutcome, setReconcilingOutcome] = useState<ReconciliationOutcome | null>(null);
  const [pendingReconciliationOutcome, setPendingReconciliationOutcome] = useState<ReconciliationOutcome | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthToken, setReauthToken] = useState("");
  const [reauthenticating, setReauthenticating] = useState(false);
  const [isPending, startTransition] = useTransition();
  const activeFulfillmentStatus = fulfillmentJob?.status ?? fulfillmentStatus;
  const manualDeliveryBlock = getManualDeliveryBlock(activeFulfillmentStatus);
  const isDeferredAutomaticOrder = (fulfillmentType === "API" || fulfillmentType === "LOCAL_INVENTORY")
    && (status === "DA_THANH_TOAN" || status === "DANG_XU_LY" || status === "CHO_XU_LY_THU_CONG" || status === "LOI_API");
  const canDeliverManually = deliveredOrderCode !== orderCode && !paymentReviewRequired && !manualDeliveryBlock && ((fulfillmentType === "MANUAL"
    && (status === "DA_THANH_TOAN" || status === "DANG_XU_LY" || status === "CHO_XU_LY_THU_CONG" || status === "LOI_API"))
    || isDeferredAutomaticOrder);
  const canQueueAutomatically = deliveredOrderCode !== orderCode && !paymentReviewRequired && !manualDeliveryBlock && fulfillmentType === "API"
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

  async function reconcileFulfillment(outcome: ReconciliationOutcome) {
    if (reconciliationReason.trim().length < 5) {
      setMessage("Nhập lý do và bằng chứng đã kiểm tra nguồn, ít nhất 5 ký tự.");
      return;
    }
    if (outcome === "CONFIRMED_DELIVERED" && !reconciliationDelivery.trim()) {
      setMessage("Nhập chính xác nội dung nguồn đã cấp để giao cho khách.");
      return;
    }

    setMessage("");
    setReconcilingOutcome(outcome);
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/reconcile-fulfillment`, {
        body: JSON.stringify({
          delivery_content: reconciliationDelivery.trim(),
          outcome,
          provider_order_id: reconciliationProviderOrderId.trim(),
          reason: reconciliationReason.trim(),
        }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setPendingReconciliationOutcome(outcome);
        setNeedsReauth(true);
        setMessage("Thao tác này cần xác thực lại admin trước khi lưu.");
        return;
      }
      setMessage(payload.result?.message ?? payload.message ?? (response.ok ? "Đã lưu kết quả đối soát." : "Không thể lưu kết quả đối soát."));
      if (response.ok && payload.ok) {
        setNeedsReauth(false);
        setPendingReconciliationOutcome(null);
        refreshPage();
      }
    } catch {
      setMessage("Mất kết nối khi lưu đối soát. Hệ thống chưa tự thử lại; hãy kiểm tra rồi thao tác lại.");
    } finally {
      setReconcilingOutcome(null);
    }
  }

  async function reauthenticateAndReconcile() {
    if (!pendingReconciliationOutcome || !reauthPassword || !/^\d{6}$/.test(reauthToken)) {
      setMessage("Nhập mật khẩu admin và đúng 6 số MFA hiện tại.");
      return;
    }
    setReauthenticating(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/auth/reauth", {
        body: JSON.stringify({ password: reauthPassword, token: reauthToken }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Mật khẩu hoặc mã MFA không đúng.");
        return;
      }
      const outcome = pendingReconciliationOutcome;
      setNeedsReauth(false);
      setReauthPassword("");
      setReauthToken("");
      await reconcileFulfillment(outcome);
    } catch {
      setMessage("Mất kết nối khi xác thực lại. Chưa có kết quả đối soát nào được lưu.");
    } finally {
      setReauthenticating(false);
    }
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
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/delivery`, {
        body: JSON.stringify({ content: deliveryContent.trim() }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "PUT",
      });
      const payload = await response.json().catch(() => ({}));
      setMessage(payload.message ?? (response.ok ? "Đã lưu giao hàng. Đang gửi thông báo cho khách." : "Không thể giao hàng"));
      if (response.ok && payload.ok !== false) {
        setDeliveredOrderCode(orderCode);
        setDeliveryContent("");
        refreshPage();
      }
    } catch {
      setMessage("Chưa nhận được phản hồi. Đang tải lại trạng thái đơn để kiểm tra kết quả.");
      refreshPage();
    } finally {
      setSavingDelivery(false);
    }
  }

  const manualDelivery = <div className="grid gap-3">
    <div><p className="font-bold text-ink">Nội dung giao cho khách · Số lượng: {quantity}</p><p className="mt-1 text-sm text-slate-600">Nhập đủ tài khoản, mật khẩu, link kích hoạt hoặc hướng dẫn theo số lượng khách mua. Nội dung chỉ hiện cho khách của đơn này.</p></div>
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
      {paymentReviewRequired ? (
        <div className="flex gap-3 rounded-md border border-red-300 bg-red-50 p-4 text-red-950">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <div>
            <p className="font-bold">Khoản tiền đang chờ đối soát</p>
            <p className="mt-1 text-sm text-red-800">Không giao thêm hàng. Kiểm tra giao dịch và chuyển hoàn thực tế trước khi đóng đối soát.</p>
            <Link className="mt-2 inline-flex text-sm font-bold underline underline-offset-2" href="/admin/payments">Mở hàng chờ Thanh toán</Link>
          </div>
        </div>
      ) : null}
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

      {activeFulfillmentStatus === "UNKNOWN" ? (
        <div className="grid gap-4 rounded-md border-2 border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div className="flex gap-3">
            <ShieldCheck className="mt-0.5 shrink-0" size={20} />
            <div>
              <p className="font-bold">Cần đối soát kết quả giao hàng</p>
              <p className="mt-1 text-sm leading-6 text-amber-800">Nguồn có thể đã tạo đơn trước khi kết nối bị ngắt. Hệ thống đã khóa tự động thử lại và khóa giao thủ công để tránh giao hai lần.</p>
            </div>
          </div>
          <div className="grid gap-2 rounded-md border border-amber-200 bg-white p-3 text-sm sm:grid-cols-2">
            <p><span className="text-slate-500">Mã đơn tại nguồn:</span> <strong className="font-mono">{fulfillmentJob?.provider_order_id ?? "Chưa nhận được"}</strong></p>
            <p><span className="text-slate-500">Lỗi ghi nhận:</span> <strong>{fulfillmentJob?.last_error_safe ?? "Mất kết nối hoặc worker dừng giữa chừng"}</strong></p>
          </div>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            Kết quả kiểm tra tại nguồn <span className="font-normal text-slate-500">Bắt buộc, được lưu vào audit</span>
            <textarea className="min-h-20 rounded-md border border-amber-300 bg-white p-3 outline-none focus:border-amber-500" maxLength={500} onChange={(event) => setReconciliationReason(event.target.value)} placeholder="Ví dụ: Đã tra mã đơn và lịch sử mua tại nguồn lúc 20:15, không có giao dịch được tạo..." value={reconciliationReason} />
          </label>
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-md border border-blue-200 bg-blue-50 p-3">
              <p className="font-bold text-blue-950">Nguồn xác nhận chưa tạo đơn</p>
              <p className="mt-1 text-sm leading-5 text-blue-800">Đóng lần gọi cũ và tạo một lượt giao mới với mã chống trùng mới.</p>
              <Button className="mt-3" disabled={Boolean(reconcilingOutcome) || reauthenticating} onClick={() => reconcileFulfillment("CONFIRMED_NOT_CREATED")}>
                {reconcilingOutcome === "CONFIRMED_NOT_CREATED" ? <LoaderCircle className="animate-spin" size={16} /> : <RotateCcw size={16} />}
                Xác nhận chưa tạo · gọi lại
              </Button>
            </section>
            <section className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
              <p className="font-bold text-emerald-950">Nguồn xác nhận đã giao</p>
              <p className="mt-1 text-sm leading-5 text-emerald-800">Nhập kết quả nguồn đã cấp; hệ thống hoàn tất đơn mà không gọi API lần nữa.</p>
              <label className="mt-3 grid gap-1 text-xs font-semibold text-slate-600">Mã đơn tại nguồn <span className="font-normal">Nếu có</span><input className="h-10 rounded-md border border-emerald-200 bg-white px-3 font-mono text-sm outline-none focus:border-emerald-500" maxLength={200} onChange={(event) => setReconciliationProviderOrderId(event.target.value)} value={reconciliationProviderOrderId} /></label>
              <label className="mt-2 grid gap-1 text-xs font-semibold text-slate-600">Nội dung giao cho khách<textarea className="min-h-24 rounded-md border border-emerald-200 bg-white p-3 text-sm outline-none focus:border-emerald-500" maxLength={10_000} onChange={(event) => setReconciliationDelivery(event.target.value)} placeholder={"Tài khoản: ...\nMật khẩu: ...\nLink hoặc hướng dẫn: ..."} value={reconciliationDelivery} /></label>
              <Button className="mt-3" disabled={Boolean(reconcilingOutcome) || reauthenticating} onClick={() => reconcileFulfillment("CONFIRMED_DELIVERED")}>
                {reconcilingOutcome === "CONFIRMED_DELIVERED" ? <LoaderCircle className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
                Xác nhận nguồn đã giao
              </Button>
            </section>
          </div>
          {needsReauth ? (
            <div className="grid gap-3 rounded-md border border-amber-400 bg-white p-4">
              <div><p className="font-bold">Xác thực lại để chốt đối soát</p><p className="mt-1 text-sm text-slate-600">Quyết định này có thể gọi lại nguồn hoặc giao hàng cho khách.</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold text-slate-700">Mật khẩu admin<input autoComplete="current-password" className="h-10 rounded-md border border-slate-300 px-3" onChange={(event) => setReauthPassword(event.target.value)} type="password" value={reauthPassword} /></label>
                <label className="grid gap-1 text-sm font-semibold text-slate-700">Mã MFA<input autoComplete="one-time-code" className="h-10 rounded-md border border-slate-300 px-3 font-mono" inputMode="numeric" maxLength={6} onChange={(event) => setReauthToken(event.target.value.replace(/\D/g, ""))} value={reauthToken} /></label>
              </div>
              <Button disabled={reauthenticating} onClick={reauthenticateAndReconcile}>
                {reauthenticating ? <LoaderCircle className="animate-spin" size={16} /> : <ShieldCheck size={16} />}
                {reauthenticating ? "Đang xác thực..." : "Xác thực và lưu kết quả"}
              </Button>
            </div>
          ) : null}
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

      {manualDeliveryBlock && activeFulfillmentStatus !== "UNKNOWN" && status !== "DA_GIAO_HANG" ? (
        <div className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <div><p className="font-bold">Tạm khóa giao thủ công</p><p className="mt-1 text-sm text-amber-800">{manualDeliveryBlock.message}</p></div>
        </div>
      ) : null}

      {canDeliverManually ? (fulfillmentType === "MANUAL" ? <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-4">{manualDelivery}</div> : <details className="group rounded-md border border-slate-200 bg-slate-50"><summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-600"><span className="flex-1">Hoặc giao thủ công nếu nguồn không thể xử lý</span><span className="text-xs text-slate-400 group-open:hidden">Mở</span><span className="hidden text-xs text-slate-400 group-open:inline">Đóng</span></summary><div className="border-t border-slate-200 bg-white p-4">{manualDelivery}</div></details>) : null}

      {status === "DANG_GOI_API" ? <p className="rounded-md bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">Hệ thống đang gọi API nguồn, chưa cần thao tác.</p> : null}
      {status === "DA_GIAO_HANG" || deliveredOrderCode === orderCode ? <p className="rounded-md bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">Đã lưu giao hàng thành công.</p> : null}
      {!paymentReviewRequired && (status === "DA_HUY" || status === "DA_HOAN_TIEN") ? <p className="rounded-md bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-600">Đơn đã kết thúc, không thể giao thêm.</p> : null}
      {message ? <p className="rounded-md border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700">{message}</p> : null}
    </div>
  );
}
