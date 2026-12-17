"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, LoaderCircle, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getAdminOrderStatusOption, getAdminOrderStatusOptions } from "@/lib/admin-order-status";
import { csrfHeader } from "@/lib/client/csrf";
import { getManualDeliveryBlock } from "@/lib/manual-delivery-safety";
import { parseMoneyInput } from "@/lib/money";
import { formatCurrency } from "@/lib/utils";
import { WARRANTY_OPTIONS } from "@/lib/warranty";
import type { FulfillmentJobStatus, Order, OrderStatus, Product, Provider } from "@/types";

type Draft = {
  costPrice: string;
  customerContact: string;
  customerName: string;
  customerNote: string;
  deliveryContent: string;
  productName: string;
  reason: string;
  sellPrice: string;
  sourceProductId: string;
  sourceProviderId: string;
  status: OrderStatus;
  warrantyPolicy: string;
};

type UpdatePayload = {
  code?: string;
  message?: string;
  ok?: boolean;
};

function createDraft(order: Order): Draft {
  return {
    costPrice: String(order.cost_price),
    customerContact: order.customer_contact,
    customerName: order.customer_name,
    customerNote: order.customer_note ?? "",
    deliveryContent: "",
    productName: order.product_name,
    reason: "",
    sellPrice: String(order.sell_price),
    sourceProductId: order.shop_product_id ?? "",
    sourceProviderId: order.provider_id ?? "",
    status: order.status,
    warrantyPolicy: order.warranty_policy_snapshot ?? "",
  };
}

export function AdminOrderEditor({
  fulfillmentStatus,
  order,
  providers,
}: {
  fulfillmentStatus?: FulfillmentJobStatus | null;
  order: Order;
  providers: Provider[];
}) {
  const router = useRouter();
  const [availableProducts, setAvailableProducts] = useState<Product[]>([]);
  const [draft, setDraft] = useState(() => createDraft(order));
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [loadedSourceProviderId, setLoadedSourceProviderId] = useState("");
  const [needsReauth, setNeedsReauth] = useState(false);
  const [open, setOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthToken, setReauthToken] = useState("");
  const [reauthenticating, setReauthenticating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sourcePanelOpen, setSourcePanelOpen] = useState(false);
  const manualDeliveryBlock = getManualDeliveryBlock(fulfillmentStatus);
  const manualDeliveryBlocked = Boolean(manualDeliveryBlock);
  const statusOptions = useMemo(
    () => getAdminOrderStatusOptions(order).filter((option) => !manualDeliveryBlocked || option.value === order.status),
    [manualDeliveryBlocked, order],
  );
  const statusInfo = getAdminOrderStatusOption(draft.status);
  const sellPrice = parseMoneyInput(draft.sellPrice) ?? 0;
  const costPrice = parseMoneyInput(draft.costPrice) ?? 0;
  const isLoss = costPrice > sellPrice;
  const countsRevenue = draft.status === "DA_GIAO_HANG" && order.payment_status !== "REFUNDED";
  const isTerminalStatus = draft.status === "DA_HUY" || draft.status === "DA_HOAN_TIEN";
  const canChangeSource = !manualDeliveryBlocked && !["DANG_GOI_API", "DA_GIAO_HANG", "DA_HUY", "DA_HOAN_TIEN"].includes(order.status);
  const sourceChanged = draft.sourceProductId !== (order.shop_product_id ?? "");
  const sourceLoading = Boolean(sourcePanelOpen && draft.sourceProviderId && loadedSourceProviderId !== draft.sourceProviderId);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) close();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  // `close` only resets local modal state and intentionally follows the current order prop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, saving]);

  useEffect(() => {
    if (!open || !sourcePanelOpen || !draft.sourceProviderId || !canChangeSource) return;
    const controller = new AbortController();
    const providerId = draft.sourceProviderId;
    fetch(`/api/admin/products?provider_id=${encodeURIComponent(draft.sourceProviderId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => null) as { data?: Product[]; message?: string } | null;
        if (!response.ok) throw new Error(payload?.message || "Không thể tải sản phẩm của kho");
        setAvailableProducts(Array.isArray(payload?.data) ? payload.data : []);
        setLoadedSourceProviderId(providerId);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setAvailableProducts([]);
        setLoadedSourceProviderId(providerId);
        setMessage({ error: true, text: error instanceof Error ? error.message : "Không thể tải sản phẩm của kho" });
      });
    return () => controller.abort();
  }, [canChangeSource, draft.sourceProviderId, open, sourcePanelOpen]);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function close() {
    if (saving) return;
    setOpen(false);
    setMessage(null);
    setNeedsReauth(false);
    setReauthPassword("");
    setReauthToken("");
    setSourcePanelOpen(false);
    setDraft(createDraft(order));
  }

  async function requestUpdate() {
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(order.order_code)}`, {
        body: JSON.stringify({
          cost_price: draft.costPrice,
          customer_contact: draft.customerContact,
          customer_name: draft.customerName,
          customer_note: draft.customerNote,
          delivery_content: draft.deliveryContent,
          product_name: draft.productName,
          reason: draft.reason,
          sell_price: draft.sellPrice,
          source_provider_id: draft.sourceProviderId || null,
          source_shop_product_id: draft.sourceProductId || null,
          status: draft.status,
          warranty_policy: draft.warrantyPolicy || null,
        }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "PATCH",
      });
    const payload = await response.json().catch(() => null) as UpdatePayload | null;
    return { payload, response };
  }

  function finishUpdate() {
    setMessage(null);
    setNeedsReauth(false);
    setReauthPassword("");
    setReauthToken("");
    setSourcePanelOpen(false);
    setOpen(false);
    router.refresh();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canChangeSource && draft.sourceProviderId !== (order.provider_id ?? "") && !draft.sourceProductId) {
      setMessage({ error: true, text: "Hãy chọn sản phẩm tương ứng trong kho mới trước khi lưu." });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const { payload, response } = await requestUpdate();
      if (response.status === 403 && payload?.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        setMessage({ error: true, text: "Phiên xác thực nhạy cảm đã hết hạn. Nhập lại mật khẩu admin và mã MFA để lưu thay đổi." });
        return;
      }
      if (!response.ok || !payload?.ok) throw new Error(payload?.message || (response.status === 403 ? "Phiên bảo vệ không còn hợp lệ. Hãy tải lại trang và đăng nhập lại nếu lỗi tiếp tục." : "Không thể cập nhật đơn hàng"));
      finishUpdate();
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : "Không thể cập nhật đơn hàng" });
    } finally {
      setSaving(false);
    }
  }

  async function reauthenticateAndSave() {
    if (!reauthPassword || !/^\d{6}$/.test(reauthToken)) {
      setMessage({ error: true, text: "Nhập mật khẩu admin và đúng 6 số MFA hiện tại." });
      return;
    }
    setReauthenticating(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/auth/reauth", {
        body: JSON.stringify({ password: reauthPassword, token: reauthToken }),
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        method: "POST",
      });
      const payload = await response.json().catch(() => null) as UpdatePayload | null;
      if (!response.ok || !payload?.ok) throw new Error(payload?.message || "Mật khẩu hoặc mã MFA không đúng");

      const update = await requestUpdate();
      if (!update.response.ok || !update.payload?.ok) {
        throw new Error(update.payload?.message || "Đã xác thực nhưng chưa thể lưu đơn hàng");
      }
      finishUpdate();
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : "Không thể xác thực lại" });
    } finally {
      setReauthenticating(false);
    }
  }

  return (
    <>
      <button className="inline-flex h-9 items-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white transition hover:bg-slate-700" onClick={() => { setLoadedSourceProviderId(""); setOpen(true); }} type="button">
        <Pencil size={14} /> Chỉnh sửa đơn
      </button>
      {open ? (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/55 p-3 backdrop-blur-sm">
          <button aria-label="Đóng" className="absolute inset-0" onClick={close} type="button" />
          <form className="relative z-10 max-h-[calc(100vh-24px)] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-2xl" onSubmit={submit}>
            <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white px-5 py-4">
              <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">Điều chỉnh nghiệp vụ</p><h2 className="mt-1 text-xl font-bold text-ink">Chỉnh sửa đơn {order.order_code}</h2></div>
              <button aria-label="Đóng" className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100" onClick={close} type="button"><X size={18} /></button>
            </div>
            <div className="grid gap-5 p-5 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">Trạng thái đơn<select className="h-11 rounded-md border border-slate-300 px-3 outline-none focus:border-blue-500" onChange={(event) => update("status", event.target.value as OrderStatus)} value={draft.status}>{statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
              {order.payment_review_required ? <div className="flex gap-3 rounded-md border border-red-300 bg-red-50 p-4 text-red-950 sm:col-span-2"><AlertTriangle className="mt-0.5 shrink-0" size={18} /><div><p className="font-bold">Khoản tiền này phải xử lý tại trang Thanh toán</p><p className="mt-1 text-sm text-red-800">Không đổi trạng thái đơn tại đây. Sau khi chuyển hoàn thực tế, vào Thanh toán và nhập mã giao dịch hoàn để đóng đối soát.</p></div></div> : null}
              {manualDeliveryBlock ? <div className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:col-span-2"><AlertTriangle className="mt-0.5 shrink-0" size={18} /><div><p className="font-bold">Không thể đánh dấu đã giao hoặc đổi kho</p><p className="mt-1 text-sm text-amber-800">{manualDeliveryBlock.message}</p></div></div> : null}
              <details className="group rounded-md border border-slate-200 sm:col-span-2"><summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3"><span className="min-w-0 flex-1"><strong className="block text-sm text-ink">Thông tin khách, sản phẩm và giá</strong><small className="mt-0.5 block text-xs text-slate-500">Chỉ mở khi cần sửa dữ liệu đã ghi nhận.</small></span><ChevronDown className="text-slate-400 transition group-open:rotate-180" size={16} /></summary><div className="grid gap-4 border-t border-slate-200 p-4 sm:grid-cols-2"><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Khách hàng<input className="h-11 rounded-md border border-slate-300 px-3 outline-none focus:border-blue-500" onChange={(event) => update("customerName", event.target.value)} required value={draft.customerName} /></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Liên hệ<input className="h-11 rounded-md border border-slate-300 px-3 outline-none focus:border-blue-500" onChange={(event) => update("customerContact", event.target.value)} value={draft.customerContact} /></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">Sản phẩm<input className="h-11 rounded-md border border-slate-300 px-3 outline-none focus:border-blue-500" onChange={(event) => update("productName", event.target.value)} required value={draft.productName} /></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Giá bán<input className="h-11 rounded-md border border-slate-300 px-3 outline-none focus:border-blue-500" inputMode="numeric" onChange={(event) => update("sellPrice", event.target.value)} required value={draft.sellPrice} /></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Giá vốn<input className="h-11 rounded-md border border-slate-300 px-3 outline-none focus:border-blue-500" inputMode="numeric" onChange={(event) => update("costPrice", event.target.value)} required value={draft.costPrice} /></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Bảo hành<select className="h-11 rounded-md border border-slate-300 px-3 outline-none focus:border-blue-500" onChange={(event) => update("warrantyPolicy", event.target.value)} value={draft.warrantyPolicy}><option value="">Không ghi nhận</option>{draft.warrantyPolicy && !WARRANTY_OPTIONS.some(value => value === draft.warrantyPolicy) && <option>{draft.warrantyPolicy}</option>}{WARRANTY_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}</select></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">Ghi chú khách<textarea className="min-h-20 rounded-md border border-slate-300 p-3 outline-none focus:border-blue-500" maxLength={500} onChange={(event) => update("customerNote", event.target.value)} value={draft.customerNote} /></label></div></details>
              <details className="group rounded-md border border-slate-200 sm:col-span-2" onToggle={(event) => setSourcePanelOpen(event.currentTarget.open)}><summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3"><span className="min-w-0 flex-1"><strong className="block text-sm text-ink">Đổi kho xử lý</strong><small className="mt-0.5 block text-xs text-slate-500">Thực hiện riêng khi nguồn cũ chưa phát sinh kết quả cần đối soát.</small></span><ChevronDown className="text-slate-400 transition group-open:rotate-180" size={16} /></summary><div className="grid gap-4 border-t border-slate-200 bg-blue-50/50 p-4 sm:grid-cols-2"><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Kho xử lý<select className="h-11 rounded-md border border-blue-200 bg-white px-3 outline-none focus:border-blue-500 disabled:bg-slate-100" disabled={!canChangeSource} onChange={(event) => { const providerId = event.target.value; setLoadedSourceProviderId(""); setDraft((current) => ({ ...current, sourceProductId: providerId === (order.provider_id ?? "") ? order.shop_product_id ?? "" : "", sourceProviderId: providerId })); }} value={draft.sourceProviderId}><option value="">Chưa gắn kho</option>{providers.filter((provider) => provider.is_active).map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</select></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Sản phẩm tại kho<select className="h-11 rounded-md border border-blue-200 bg-white px-3 outline-none focus:border-blue-500 disabled:bg-slate-100" disabled={!canChangeSource || !draft.sourceProviderId || sourceLoading} onChange={(event) => { const productId = event.target.value; const product = availableProducts.find((item) => item.id === productId); setDraft((current) => ({ ...current, costPrice: product ? String(product.cost_price) : current.costPrice, productName: product?.name ?? current.productName, sourceProductId: productId })); }} value={draft.sourceProductId}><option value="">{sourceLoading ? "Đang tải sản phẩm..." : "Chọn sản phẩm tương ứng"}</option>{availableProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · vốn {formatCurrency(product.cost_price)} · {product.stock_status === "AVAILABLE" ? "còn hàng" : "hết/đang khóa"}</option>)}</select></label>{!canChangeSource ? <p className="text-sm font-semibold text-slate-500 sm:col-span-2">Trạng thái hiện tại không cho phép đổi kho.</p> : sourceChanged ? <p className="text-sm font-semibold text-blue-800 sm:col-span-2">Khi lưu, hệ thống sẽ trả hàng đang giữ ở nguồn cũ, giữ hàng nguồn mới nếu cần và tự tạo lượt giao mới cho đơn đã thanh toán.</p> : null}</div></details>
              <div className={`flex gap-3 rounded-md border p-4 sm:col-span-2 ${statusInfo.tone === "red" ? "border-red-200 bg-red-50 text-red-800" : statusInfo.tone === "green" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : statusInfo.tone === "blue" ? "border-blue-200 bg-blue-50 text-blue-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                {statusInfo.tone === "red" ? <AlertTriangle className="mt-0.5 shrink-0" size={18} /> : <CheckCircle2 className="mt-0.5 shrink-0" size={18} />}
                <div><p className="font-bold">{statusInfo.label}</p><p className="mt-1 text-sm">{statusInfo.description}</p></div>
              </div>
              {draft.status === "DA_GIAO_HANG" && order.status !== "DA_GIAO_HANG" ? <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">Nội dung giao cho khách <span className="font-normal text-slate-400">Bắt buộc nếu đơn chưa có dữ liệu giao hàng</span><textarea className="min-h-32 rounded-md border border-emerald-300 bg-emerald-50/40 p-3 outline-none focus:border-emerald-500" maxLength={10_000} onChange={(event) => update("deliveryContent", event.target.value)} placeholder={"Tài khoản: ...\nMật khẩu: ...\n2FA hoặc link nhận hàng: ..."} value={draft.deliveryContent} /></label> : null}
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700 sm:col-span-2">Lý do chỉnh sửa <span className="font-normal text-slate-400">Bắt buộc, được lưu vào lịch sử</span><textarea className="min-h-20 rounded-md border border-slate-300 p-3 outline-none focus:border-blue-500" maxLength={300} minLength={3} onChange={(event) => update("reason", event.target.value)} required value={draft.reason} /></label>
              {needsReauth ? <div className="grid gap-4 rounded-md border border-amber-300 bg-amber-50 p-4 sm:col-span-2"><div><p className="font-bold text-amber-950">Xác thực lại để lưu đơn</p><p className="mt-1 text-sm text-amber-800">Thay đổi trạng thái và tài chính cần xác nhận lại danh tính admin.</p></div><div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Mật khẩu admin<input autoComplete="current-password" className="h-11 rounded-md border border-amber-300 bg-white px-3 outline-none focus:border-amber-500" onChange={(event) => setReauthPassword(event.target.value)} type="password" value={reauthPassword} /></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Mã MFA hiện tại<input autoComplete="one-time-code" className="h-11 rounded-md border border-amber-300 bg-white px-3 font-mono outline-none focus:border-amber-500" inputMode="numeric" maxLength={6} onChange={(event) => setReauthToken(event.target.value.replace(/\D/g, ""))} value={reauthToken} /></label></div><button className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-amber-600 px-5 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60" disabled={reauthenticating} onClick={reauthenticateAndSave} type="button">{reauthenticating ? <LoaderCircle className="animate-spin" size={15} /> : <CheckCircle2 size={15} />}{reauthenticating ? "Đang xác thực và lưu..." : "Xác thực và lưu thay đổi"}</button></div> : null}
              <div className={`rounded-md border p-4 sm:col-span-2 ${isLoss || isTerminalStatus ? "border-red-200 bg-red-50" : countsRevenue ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
                <p className="font-bold text-ink">Doanh thu {formatCurrency(sellPrice)} · Vốn {formatCurrency(costPrice)} · Lãi {formatCurrency(sellPrice - costPrice)}</p>
                <p className="mt-1 text-sm text-slate-600">{isLoss ? "Cảnh báo: giá vốn kho mới cao hơn số tiền bán, đơn này sẽ bị lỗ." : countsRevenue ? "Đơn được tính vào doanh thu vì đã giao hàng và chưa hoàn tiền." : isTerminalStatus ? "Đơn sẽ bị loại khỏi doanh thu và lợi nhuận." : "Đơn chưa được tính doanh thu cho đến khi giao hàng thành công."}</p>
              </div>
              {message ? <p className={`rounded-md px-4 py-3 text-sm font-semibold sm:col-span-2 ${message.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{message.text}</p> : null}
            </div>
            <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4"><button className="h-10 rounded-md border border-slate-300 px-4 font-semibold text-slate-600" disabled={saving || reauthenticating} onClick={close} type="button">Hủy</button><button className="inline-flex h-10 items-center gap-2 rounded-md bg-ink px-5 font-semibold text-white disabled:opacity-60" disabled={saving || reauthenticating || needsReauth} type="submit">{saving ? <LoaderCircle className="animate-spin" size={15} /> : <Pencil size={14} />} Lưu thay đổi</button></div>
          </form>
        </div>
      ) : null}
    </>
  );
}
