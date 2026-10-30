"use client";

import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  LoaderCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { AdminOrderAttentionQueue } from "@/components/admin/AdminOrderAttentionQueue";
import { Badge } from "@/components/ui/Badge";
import { Button, LinkButton } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { adminOrderListHref, type AdminOrderListQuery, type AdminOrderWorkFilter } from "@/lib/admin-order-list";
import { getAdminOrderOperation } from "@/lib/admin-order-operations";
import { csrfHeader } from "@/lib/client/csrf";
import type { AdminOrderListItem, AdminOrderListResult } from "@/lib/db/orders";
import { parseMoneyInput } from "@/lib/money";
import { cn, formatCurrency, formatDateTime, getOrderStatusLabel, getOrderStatusTone } from "@/lib/utils";
import { WARRANTY_OPTIONS } from "@/lib/warranty";
import type { AdminOrderSummary, Order, OrderStatus, Provider } from "@/types";

type ManualOrderDraft = {
  costPrice: string;
  customerContact: string;
  customerName: string;
  note: string;
  productName: string;
  providerId: string;
  sellPrice: string;
  soldAt: string;
  status: Extract<OrderStatus, "CHO_XU_LY_THU_CONG" | "DA_GIAO_HANG">;
  warrantyPolicy: string;
};

function needsAttention(order: AdminOrderListItem) {
  return Boolean(getAdminOrderOperation(order));
}

const STATUS_OPTIONS: Array<{ label: string; value: OrderStatus | "ALL" }> = [
  { label: "Tất cả trạng thái", value: "ALL" },
  { label: "Chờ thanh toán", value: "CHO_THANH_TOAN" },
  { label: "Đã thanh toán", value: "DA_THANH_TOAN" },
  { label: "Đang xử lý", value: "DANG_XU_LY" },
  { label: "Đang chuẩn bị hàng", value: "DANG_GOI_API" },
  { label: "Chờ xử lý thủ công", value: "CHO_XU_LY_THU_CONG" },
  { label: "Đã giao hàng", value: "DA_GIAO_HANG" },
  { label: "Lỗi xử lý", value: "LOI_API" },
  { label: "Đã hủy", value: "DA_HUY" },
  { label: "Đã hoàn tiền", value: "DA_HOAN_TIEN" },
];

function localDateTimeValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function emptyDraft(providers: Provider[]): ManualOrderDraft {
  return {
    costPrice: "",
    customerContact: "",
    customerName: "Khách lẻ",
    note: "",
    productName: "",
    providerId: providers.find((provider) => provider.code === "OWN_STORE")?.id ?? providers[0]?.id ?? "",
    sellPrice: "",
    soldAt: localDateTimeValue(),
    status: "DA_GIAO_HANG",
    warrantyPolicy: "Bảo hành full",
  };
}

export function AdminOrderTable({
  providers,
  query,
  result,
}: {
  providers: Provider[];
  query: AdminOrderListQuery;
  result: AdminOrderListResult;
}) {
  const router = useRouter();
  const [, startRefresh] = useTransition();
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draft, setDraft] = useState<ManualOrderDraft>(() => emptyDraft(providers));
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const latestUpdatedAt = useRef(result.latestUpdatedAt);
  const sellPrice = parseMoneyInput(draft.sellPrice) ?? 0;
  const costPrice = parseMoneyInput(draft.costPrice) ?? 0;

  const providerMap = useMemo(() => new Map(providers.map((provider) => [provider.id, provider])), [providers]);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1)
    .slice(Math.max(0, result.page - 3), Math.max(5, result.page + 2));

  function notify(text: string, error = false) {
    setMessage({ error, text });
    window.setTimeout(() => setMessage((current) => current?.text === text ? null : current), 3200);
  }

  function openCreate() {
    setDraft(emptyDraft(providers));
    setShowCreate(true);
  }

  const refreshOrders = useCallback(() => {
    startRefresh(() => router.refresh());
  }, [router]);

  useEffect(() => {
    latestUpdatedAt.current = result.latestUpdatedAt;
  }, [result.latestUpdatedAt]);

  useEffect(() => {
    if (!showCreate) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !submitting) setShowCreate(false); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", close);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", close); };
  }, [showCreate, submitting]);

  useEffect(() => {
    const onSummary = (event: Event) => {
      const summary = (event as CustomEvent<AdminOrderSummary>).detail;
      if (summary?.latestUpdatedAt !== latestUpdatedAt.current) refreshOrders();
    };
    window.addEventListener("admin-order-summary", onSummary);
    const fallback = window.setInterval(refreshOrders, 30_000);
    return () => { window.removeEventListener("admin-order-summary", onSummary); window.clearInterval(fallback); };
  }, [refreshOrders]);

  async function copyOrderCode(code: string) {
    await navigator.clipboard.writeText(code);
    notify("Đã sao chép mã đơn");
  }

  async function createManualOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({
          cost_price: draft.costPrice,
          customer_contact: draft.customerContact,
          customer_name: draft.customerName,
          note: draft.note,
          product_name: draft.productName,
          provider_id: draft.providerId,
          sell_price: draft.sellPrice,
          sold_at: new Date(draft.soldAt).toISOString(),
          status: draft.status,
          warranty_policy: draft.warrantyPolicy,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.data) throw new Error(payload.message ?? "Không thể thêm đơn hàng");
      const order = payload.data as Order;
      setShowCreate(false);
      notify(order.status === "DA_GIAO_HANG" ? "Đã thêm đơn và cộng vào doanh thu" : "Đã thêm đơn chờ xử lý");
      refreshOrders();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Không thể thêm đơn hàng", true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {message ? <div aria-live="polite" className={cn("fixed right-5 top-5 z-[170] flex items-center gap-2 rounded-md px-4 py-3 text-sm font-semibold text-white shadow-xl", message.error ? "bg-red-600" : "bg-emerald-600")}>{message.error ? <X size={16} /> : <Check size={16} />}{message.text}</div> : null}

      <h2 className="sr-only">Trung tâm xử lý đơn hàng</h2>

      {query.work === "ATTENTION" ? (
        <section className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Tóm tắt hàng chờ xử lý">
          <div className="flex items-center justify-between rounded-xl border border-red-200/90 bg-gradient-to-br from-red-50/70 to-white p-4 shadow-2xs transition hover:shadow-sm">
            <div>
              <span className="text-xs font-semibold text-red-700">Đối soát thanh toán</span>
              <strong className="mt-1 block text-2xl font-bold text-red-950 tabular-nums">{result.counts.paymentReview}</strong>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-red-100/80 text-red-700">
              <ShieldAlert size={20} />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-amber-200/90 bg-gradient-to-br from-amber-50/70 to-white p-4 shadow-2xs transition hover:shadow-sm">
            <div>
              <span className="text-xs font-semibold text-amber-700">Lỗi hoặc rủi ro giao</span>
              <strong className="mt-1 block text-2xl font-bold text-amber-950 tabular-nums">{result.counts.fulfillmentRisk}</strong>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-amber-100/80 text-amber-700">
              <AlertTriangle size={20} />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-blue-200/90 bg-gradient-to-br from-blue-50/70 to-white p-4 shadow-2xs transition hover:shadow-sm">
            <div>
              <span className="text-xs font-semibold text-blue-700">Chờ admin giao</span>
              <strong className="mt-1 block text-2xl font-bold text-blue-950 tabular-nums">{result.counts.manualDelivery}</strong>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-blue-100/80 text-blue-700">
              <Clock size={20} />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-violet-200/90 bg-gradient-to-br from-violet-50/70 to-white p-4 shadow-2xs transition hover:shadow-sm">
            <div>
              <span className="text-xs font-semibold text-violet-700">Đã nhận tiền, chưa giao</span>
              <strong className="mt-1 block text-2xl font-bold text-violet-950 tabular-nums">{result.counts.paidWaiting}</strong>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-violet-100/80 text-violet-700">
              <CheckCircle2 size={20} />
            </div>
          </div>
        </section>
      ) : null}

      <section className="overflow-visible rounded-xl border border-slate-200 bg-white shadow-soft">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {([
              { label: "Cần xử lý", value: "ATTENTION" as AdminOrderWorkFilter, count: result.counts.attention },
              { label: "Tất cả đơn", value: "ALL" as AdminOrderWorkFilter, count: result.counts.all },
              { label: "Đã giao", value: "DELIVERED" as AdminOrderWorkFilter, count: result.counts.delivered },
            ]).map((item) => (
              <Link
                key={item.value}
                href={adminOrderListHref(query, { page: 1, status: null, work: item.value })}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition whitespace-nowrap",
                  query.work === item.value
                    ? "bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/60",
                )}
              >
                <span>{item.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                    query.work === item.value ? "bg-slate-100 text-slate-700" : "bg-slate-200/60 text-slate-500",
                  )}
                >
                  {item.count}
                </span>
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Hôm nay: {formatCurrency(result.counts.revenueToday)}
            </span>
            <Button className="h-9 gap-1.5 rounded-lg bg-navy px-3.5 text-xs font-semibold text-white shadow-2xs hover:bg-navy/90" onClick={openCreate}>
              <Plus size={15} />
              <span>Thêm đơn</span>
            </Button>
          </div>
        </div>

        <form className="flex flex-wrap items-center gap-2.5 p-3" method="get">
          <input name="work" type="hidden" value={query.work} />
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <Input className="h-9 pl-9 text-xs" defaultValue={query.query} name="q" placeholder="Mã đơn, SĐT/email, sản phẩm, nội dung CK..." />
          </div>
          <select className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-ink outline-none transition focus:border-slate-400" defaultValue={query.status ?? "ALL"} name="status">
            {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-ink outline-none transition focus:border-slate-400" defaultValue={query.providerId ?? "ALL"} name="provider">
            <option value="ALL">Tất cả nguồn hàng</option>
            {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <select className="h-9 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs font-medium text-ink outline-none transition focus:border-slate-400" defaultValue={query.period} name="period">
              <option value="ALL">Mọi thời gian</option><option value="TODAY">Hôm nay</option><option value="7D">7 ngày qua</option><option value="30D">30 ngày qua</option>
            </select>
          </div>
          <Button className="h-9 gap-1 rounded-lg px-3.5 text-xs font-semibold" type="submit"><Search size={14} /><span>Lọc</span></Button>
          <Link className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition shadow-2xs" href="/admin/orders"><RefreshCw size={13} /><span>Đặt lại</span></Link>
        </form>
      </section>

      <section className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        {result.items.length === 0 ? (
          <div className="px-6 py-20 text-center"><Package className="mx-auto text-slate-300" size={38} /><p className="mt-4 text-lg font-bold text-ink">{query.work === "ATTENTION" ? "Không có đơn cần xử lý" : "Không có đơn hàng phù hợp"}</p><p className="mt-2 text-sm text-slate-500">{query.work === "ATTENTION" ? "Mọi đơn hiện tại đã được xử lý hoặc đang chờ thanh toán." : "Thử đổi bộ lọc hoặc từ khóa tìm kiếm."}</p>{query.work === "ATTENTION" ? <Link className="mt-4 inline-block text-sm font-bold text-emerald-700" href={adminOrderListHref(query, { page: 1, work: "ALL" })}>Xem tất cả đơn</Link> : null}</div>
        ) : query.work === "ATTENTION" ? (
          <AdminOrderAttentionQueue items={result.items} onCopy={(orderCode) => void copyOrderCode(orderCode)} providers={providers} />
        ) : (
          <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead><tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><th className="px-4 py-3 font-semibold">Đơn hàng</th><th className="px-4 py-3 font-semibold">Khách nhận</th><th className="px-4 py-3 font-semibold">Sản phẩm / nguồn</th><th className="px-4 py-3 font-semibold">Thanh toán</th><th className="px-4 py-3 text-right font-semibold">Xử lý</th></tr></thead>
              <tbody>{result.items.map((order) => {
                const provider = order.provider_id ? providerMap.get(order.provider_id) : null;
                return <tr className="border-b border-slate-100 transition hover:bg-slate-50/80 last:border-0" key={order.id}>
                  <td className="px-4 py-3"><div className="flex items-center gap-2"><span className="font-mono font-bold text-ink">{order.order_code}</span><button aria-label="Sao chép mã đơn" className="text-slate-400 hover:text-ink" onClick={() => void copyOrderCode(order.order_code)} type="button"><Copy size={14} /></button></div><p className="mt-1 text-xs text-slate-400">{formatDateTime(order.created_at)}</p></td>
                  <td className="max-w-[220px] px-4 py-3"><p className="font-semibold text-ink">{order.customer_name}</p><p className="mt-1 truncate text-xs text-slate-500" title={order.customer_contact}>{order.customer_contact || "Không lưu liên hệ"}</p></td>
                  <td className="max-w-[320px] px-4 py-3"><p className="line-clamp-2 font-semibold text-ink">{order.product_name}</p><p className="mt-1 truncate text-xs text-slate-400">{provider?.name ?? "Chưa gắn nguồn"}</p></td>
                  <td className="whitespace-nowrap px-4 py-3"><p className="font-bold text-ink">{formatCurrency(order.sell_price)}</p><p className={cn("mt-1 text-xs font-semibold", order.payment_review_required ? "text-red-700" : order.paid_at ? "text-emerald-700" : "text-amber-700")}>{order.payment_review_required ? "Cần đối soát tiền" : order.payment_status === "REFUNDED" ? "Đã hoàn tiền" : order.paid_at ? "Đã thanh toán" : "Chưa thanh toán"}</p></td>
                  <td className="px-4 py-3 text-right">{order.payment_review_required ? <Badge className="mb-2" tone="red">Cần hoàn tiền</Badge> : <Badge className="mb-2" tone={getOrderStatusTone(order.status)}>{getOrderStatusLabel(order.status)}</Badge>}<LinkButton className={cn("h-9 px-3", needsAttention(order) && "bg-ink text-white hover:bg-slate-700")} href={`/admin/orders/${order.order_code}`} prefetch={false} variant={needsAttention(order) ? "primary" : "secondary"}><Eye size={14} />{needsAttention(order) ? "Xử lý đơn" : order.status === "DA_GIAO_HANG" ? "Kiểm tra" : "Xem đơn"}</LinkButton></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <div className="divide-y divide-slate-100 md:hidden">{result.items.map((order) => { const provider = order.provider_id ? providerMap.get(order.provider_id) : null; return <article className="p-4" key={order.id}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex items-center gap-2"><strong className="font-mono text-sm text-ink">{order.order_code}</strong><button aria-label="Sao chép mã đơn" className="text-slate-400" onClick={() => void copyOrderCode(order.order_code)} type="button"><Copy size={14} /></button></div><p className="mt-1 text-xs text-slate-400">{formatDateTime(order.created_at)}</p></div>{order.payment_review_required ? <Badge tone="red">Cần hoàn tiền</Badge> : <Badge tone={getOrderStatusTone(order.status)}>{getOrderStatusLabel(order.status)}</Badge>}</div><div className="mt-3 rounded-md bg-slate-50 p-3"><p className="font-semibold text-ink">{order.product_name}</p><p className="mt-1 text-xs text-slate-500">{provider?.name ?? "Chưa gắn nguồn"}</p></div><div className="mt-3 flex items-end justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{order.customer_name}</p><p className="mt-0.5 truncate text-xs text-slate-500">{order.customer_contact || "Không lưu liên hệ"}</p><p className={`mt-1 text-sm font-bold ${order.payment_review_required ? "text-red-700" : "text-emerald-700"}`}>{formatCurrency(order.sell_price)}{order.payment_review_required ? " · cần đối soát" : ""}</p></div><LinkButton className="h-9 shrink-0 px-3" href={`/admin/orders/${order.order_code}`} prefetch={false} variant={needsAttention(order) ? "primary" : "secondary"}>{needsAttention(order) ? "Xử lý" : "Kiểm tra"}</LinkButton></div></article>; })}</div>
          </>
        )}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
          <span>Hiển thị {result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1}-{Math.min(result.page * result.pageSize, result.total)} / {result.total} {query.work === "ATTENTION" ? "việc cần xử lý" : "đơn hàng"}</span>
          <div className="flex items-center gap-1"><Link aria-disabled={result.page === 1} aria-label="Trang trước" className={cn("grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white", result.page === 1 ? "pointer-events-none opacity-40" : "hover:bg-slate-100")} href={adminOrderListHref(query, { page: Math.max(1, result.page - 1) })}><ChevronLeft size={16} /></Link>{pageNumbers.map((item) => <Link className={cn("grid h-9 min-w-9 place-items-center rounded-md border px-2 font-semibold", item === result.page ? "border-amber-500 bg-amber-50 text-amber-700" : "border-transparent text-slate-600 hover:bg-slate-100")} href={adminOrderListHref(query, { page: item })} key={item}>{item}</Link>)}<Link aria-disabled={result.page === totalPages} aria-label="Trang sau" className={cn("grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white", result.page === totalPages ? "pointer-events-none opacity-40" : "hover:bg-slate-100")} href={adminOrderListHref(query, { page: Math.min(totalPages, result.page + 1) })}><ChevronRight size={16} /></Link></div>
        </footer>
      </section>

      {showCreate ? <>
        <button aria-label="Đóng biểu mẫu" className="fixed inset-0 z-[100] bg-slate-950/50" disabled={submitting} onClick={() => setShowCreate(false)} type="button" />
        <aside aria-modal="true" className="fixed inset-y-0 right-0 z-[110] flex w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl" role="dialog">
          <header className="flex items-start justify-between border-b border-slate-200 px-6 py-5"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-600">Ghi nhận bán hàng</p><h2 className="mt-1 text-2xl font-bold text-ink">Thêm đơn thủ công</h2><p className="mt-1 text-sm text-slate-500">Không gọi kho và không tạo mã thanh toán.</p></div><button aria-label="Đóng" className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100" disabled={submitting} onClick={() => setShowCreate(false)} type="button"><X size={18} /></button></header>
          <form className="flex min-h-0 flex-1 flex-col" onSubmit={createManualOrder}>
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Sản phẩm</span><Input autoFocus maxLength={200} onChange={(event) => setDraft((current) => ({ ...current, productName: event.target.value }))} placeholder="VD: ChatGPT Plus 1 tháng" required value={draft.productName} /></label>
              <div className="grid gap-4 sm:grid-cols-2"><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Giá bán</span><Input inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, sellPrice: event.target.value }))} placeholder="177k" required value={draft.sellPrice} /></label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Giá vốn thực tế</span><Input inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, costPrice: event.target.value }))} placeholder="24k" value={draft.costPrice} /></label></div>
              <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Kho / nguồn hàng</span><select className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => setDraft((current) => ({ ...current, providerId: event.target.value }))} required value={draft.providerId}>{providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</select></label>
              <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Bảo hành</span><select className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => setDraft((current) => ({ ...current, warrantyPolicy: event.target.value }))} value={draft.warrantyPolicy}><option value="">Không ghi</option>{WARRANTY_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label>
              <div className="grid gap-4 sm:grid-cols-2"><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Khách hàng</span><Input maxLength={100} onChange={(event) => setDraft((current) => ({ ...current, customerName: event.target.value }))} required value={draft.customerName} /></label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Liên hệ <span className="font-normal text-slate-400">(tùy chọn)</span></span><Input maxLength={100} onChange={(event) => setDraft((current) => ({ ...current, customerContact: event.target.value }))} value={draft.customerContact} /></label></div>
              <div className="grid gap-4 sm:grid-cols-2"><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Ngày bán</span><Input max={localDateTimeValue()} onChange={(event) => setDraft((current) => ({ ...current, soldAt: event.target.value }))} required type="datetime-local" value={draft.soldAt} /></label><label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Trạng thái</span><select className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value as ManualOrderDraft["status"] }))} value={draft.status}><option value="DA_GIAO_HANG">Đã giao hàng</option><option value="CHO_XU_LY_THU_CONG">Chờ xử lý thủ công</option></select></label></div>
              <label className="block"><span className="mb-1.5 block text-sm font-semibold text-ink">Ghi chú <span className="font-normal text-slate-400">(tùy chọn)</span></span><textarea className="min-h-24 w-full rounded-md border border-slate-200 px-3 py-2 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" maxLength={500} onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))} value={draft.note} /></label>
              <div className={cn("rounded-md border px-4 py-3", draft.status === "DA_GIAO_HANG" ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50")}><p className="text-sm font-bold text-ink">Doanh thu {formatCurrency(sellPrice)} · Vốn {formatCurrency(costPrice)} · Lãi {formatCurrency(Math.max(0, sellPrice - costPrice))}</p><p className="mt-1 text-xs text-slate-600">{draft.status === "DA_GIAO_HANG" ? "Đơn sẽ được cộng vào doanh thu ngay sau khi lưu." : "Đơn chỉ được tính doanh thu sau khi chuyển sang Đã giao hàng."}</p></div>
            </div>
            <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4"><Button disabled={submitting} onClick={() => setShowCreate(false)} variant="secondary">Hủy</Button><Button disabled={submitting} type="submit">{submitting ? <LoaderCircle className="animate-spin" size={16} /> : <Plus size={16} />}{submitting ? "Đang thêm..." : "Thêm đơn hàng"}</Button></footer>
          </form>
        </aside>
      </> : null}
    </>
  );
}
