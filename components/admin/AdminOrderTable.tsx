"use client";

import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Eye,
  LoaderCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  WalletCards,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button, LinkButton } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { csrfHeader } from "@/lib/client/csrf";
import { parseMoneyInput } from "@/lib/money";
import { countsTowardRevenue } from "@/lib/revenue";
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

const PAGE_SIZE = 10;
const ATTENTION_STATUSES = new Set<OrderStatus>([
  "DA_THANH_TOAN",
  "DANG_XU_LY",
  "DANG_GOI_API",
  "LOI_API",
  "CHO_XU_LY_THU_CONG",
]);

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

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? `${words[0][0]}${words.at(-1)?.[0] ?? ""}` : words[0]?.slice(0, 2) ?? "K").toUpperCase();
}

function startOfDay(timestamp: number) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function MetricCard({
  icon: Icon,
  label,
  note,
  tone,
  value,
}: {
  icon: typeof Package;
  label: string;
  note: string;
  tone: "amber" | "blue" | "emerald" | "violet";
  value: string;
}) {
  const tones = {
    amber: "bg-amber-50 text-amber-600 ring-amber-100",
    blue: "bg-blue-50 text-blue-600 ring-blue-100",
    emerald: "bg-emerald-50 text-emerald-600 ring-emerald-100",
    violet: "bg-violet-50 text-violet-600 ring-violet-100",
  };

  return (
    <div className="flex min-h-28 items-center gap-4 rounded-lg border border-slate-200 bg-white px-5 py-4 shadow-soft">
      <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-lg ring-1", tones[tone])}>
        <Icon size={23} />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-1 truncate text-2xl font-bold text-ink">{value}</p>
        <p className="mt-1 text-xs text-slate-400">{note}</p>
      </div>
    </div>
  );
}

export function AdminOrderTable({ orders: initialOrders, providers }: { orders: Order[]; providers: Provider[] }) {
  const [orders, setOrders] = useState(initialOrders);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draft, setDraft] = useState<ManualOrderDraft>(() => emptyDraft(providers));
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "ALL">("ALL");
  const [providerFilter, setProviderFilter] = useState("ALL");
  const [periodFilter, setPeriodFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [referenceTime] = useState(() => Date.now());
  const fetchingRef = useRef(false);
  const latestUpdatedAt = useRef(initialOrders.reduce<string | null>((latest, order) => !latest || order.updated_at > latest ? order.updated_at : latest, null));
  const sellPrice = parseMoneyInput(draft.sellPrice) ?? 0;
  const costPrice = parseMoneyInput(draft.costPrice) ?? 0;

  const providerMap = useMemo(() => new Map(providers.map((provider) => [provider.id, provider])), [providers]);
  const stats = useMemo(() => {
    const today = startOfDay(referenceTime);
    const delivered = orders.filter(countsTowardRevenue);
    const todayOrders = delivered.filter((order) => new Date(order.paid_at ?? order.created_at).getTime() >= today);
    return {
      attention: orders.filter((order) => ATTENTION_STATUSES.has(order.status)).length,
      delivered: delivered.length,
      revenueToday: todayOrders.reduce((sum, order) => sum + order.sell_price, 0),
      revenueOrders: todayOrders.length,
      total: orders.length,
    };
  }, [orders, referenceTime]);

  const filteredOrders = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("vi");
    const periodStart = periodFilter === "TODAY"
      ? startOfDay(referenceTime)
      : periodFilter === "7D"
        ? referenceTime - 7 * 24 * 60 * 60 * 1000
        : periodFilter === "30D"
          ? referenceTime - 30 * 24 * 60 * 60 * 1000
          : 0;

    return orders.filter((order) => {
      const matchesText = !normalizedQuery || [
        order.order_code,
        order.customer_name,
        order.customer_contact,
        order.product_name,
      ].some((value) => value?.toLocaleLowerCase("vi").includes(normalizedQuery));
      return matchesText
        && (statusFilter === "ALL" || order.status === statusFilter)
        && (providerFilter === "ALL" || order.provider_id === providerFilter)
        && (!periodStart || new Date(order.created_at).getTime() >= periodStart);
    });
  }, [orders, periodFilter, providerFilter, query, referenceTime, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleOrders = filteredOrders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function notify(text: string, error = false) {
    setMessage({ error, text });
    window.setTimeout(() => setMessage((current) => current?.text === text ? null : current), 3200);
  }

  function openCreate() {
    setDraft(emptyDraft(providers));
    setShowCreate(true);
  }

  const refreshOrders = useCallback(async (showIndicator = true) => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    if (showIndicator) setRefreshing(true);
    try {
      const response = await fetch("/api/admin/orders", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      const payload = await response.json() as { data?: Order[] };
      if (!response.ok || !Array.isArray(payload.data)) throw new Error("Không thể cập nhật danh sách đơn");
      latestUpdatedAt.current = payload.data.reduce<string | null>((latest, order) => !latest || order.updated_at > latest ? order.updated_at : latest, null);
      setOrders(payload.data);
    } catch (error) {
      if (showIndicator) notify(error instanceof Error ? error.message : "Không thể cập nhật danh sách đơn", true);
    } finally {
      fetchingRef.current = false;
      if (showIndicator) setRefreshing(false);
    }
  }, []);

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
      if (summary?.latestUpdatedAt !== latestUpdatedAt.current) void refreshOrders(false);
    };
    window.addEventListener("admin-order-summary", onSummary);
    const fallback = window.setInterval(() => void refreshOrders(false), 30_000);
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
      latestUpdatedAt.current = order.updated_at;
      setOrders((current) => [order, ...current.filter((item) => item.id !== order.id)]);
      setShowCreate(false);
      notify(order.status === "DA_GIAO_HANG" ? "Đã thêm đơn và cộng vào doanh thu" : "Đã thêm đơn chờ xử lý");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Không thể thêm đơn hàng", true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {message ? <div aria-live="polite" className={cn("fixed right-5 top-5 z-[170] flex items-center gap-2 rounded-md px-4 py-3 text-sm font-semibold text-white shadow-xl", message.error ? "bg-red-600" : "bg-emerald-600")}>{message.error ? <X size={16} /> : <Check size={16} />}{message.text}</div> : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={Package} label="Tổng đơn" note="Tất cả đơn trong hệ thống" tone="amber" value={String(stats.total)} />
        <MetricCard icon={Clock3} label="Đang xử lý" note="Cần theo dõi hoặc thao tác" tone="blue" value={String(stats.attention)} />
        <MetricCard icon={CheckCircle2} label="Đã giao hàng" note="Đơn đã hoàn tất" tone="emerald" value={String(stats.delivered)} />
        <MetricCard icon={WalletCards} label="Doanh thu hôm nay" note={`${stats.revenueOrders} đơn đã giao`} tone="violet" value={formatCurrency(stats.revenueToday)} />
      </section>

      <section className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
        <div className="grid gap-3 lg:grid-cols-[minmax(240px,1.5fr)_minmax(180px,0.8fr)_minmax(180px,0.8fr)_minmax(150px,0.7fr)_auto_auto]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
            <Input className="pl-10" onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Tìm mã đơn, khách hàng, sản phẩm..." value={query} />
          </label>
          <select className="h-11 rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => { setStatusFilter(event.target.value as OrderStatus | "ALL"); setPage(1); }} value={statusFilter}>
            {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select className="h-11 rounded-md border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => { setProviderFilter(event.target.value); setPage(1); }} value={providerFilter}>
            <option value="ALL">Tất cả nguồn hàng</option>
            {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select>
          <label className="relative block">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <select className="h-11 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" onChange={(event) => { setPeriodFilter(event.target.value); setPage(1); }} value={periodFilter}>
              <option value="ALL">Mọi thời gian</option><option value="TODAY">Hôm nay</option><option value="7D">7 ngày qua</option><option value="30D">30 ngày qua</option>
            </select>
          </label>
          <Button disabled={refreshing} onClick={() => void refreshOrders()} variant="secondary"><RefreshCw className={refreshing ? "animate-spin" : ""} size={16} />{refreshing ? "Đang tải" : "Làm mới"}</Button>
          <Button className="bg-amber-500 text-white hover:bg-amber-600" onClick={openCreate}><Plus size={16} />Thêm đơn</Button>
        </div>
      </section>

      <section className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft">
        {filteredOrders.length === 0 ? (
          <div className="px-6 py-20 text-center"><Package className="mx-auto text-slate-300" size={38} /><p className="mt-4 text-lg font-bold text-ink">Không có đơn hàng phù hợp</p><p className="mt-2 text-sm text-slate-500">Thử đổi bộ lọc hoặc từ khóa tìm kiếm.</p></div>
        ) : (
          <div className="table-scroll">
            <table className="w-full min-w-[1180px] border-collapse text-left text-sm">
              <thead><tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-3 font-semibold">Mã đơn</th><th className="px-4 py-3 font-semibold">Khách hàng</th><th className="px-4 py-3 font-semibold">Liên hệ</th><th className="px-4 py-3 font-semibold">Sản phẩm</th><th className="px-4 py-3 font-semibold">Giá bán</th><th className="px-4 py-3 font-semibold">Trạng thái</th><th className="px-4 py-3 font-semibold">Thời gian tạo</th><th className="px-4 py-3 text-right font-semibold">Hành động</th></tr></thead>
              <tbody>{visibleOrders.map((order) => {
                const provider = order.provider_id ? providerMap.get(order.provider_id) : null;
                return <tr className="border-b border-slate-100 transition hover:bg-slate-50/80 last:border-0" key={order.id}>
                  <td className="px-4 py-3"><div className="flex items-center gap-2"><span className="font-bold text-ink">{order.order_code}</span><button aria-label="Sao chép mã đơn" className="text-slate-400 transition hover:text-ink" onClick={() => void copyOrderCode(order.order_code)} title="Sao chép mã đơn" type="button"><Copy size={14} /></button></div></td>
                  <td className="px-4 py-3"><div className="flex items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{initials(order.customer_name)}</span><div><p className="font-semibold text-ink">{order.customer_name}</p><p className="mt-0.5 text-[11px] text-slate-400">{provider?.name ?? "Khách hàng"}</p></div></div></td>
                  <td className="max-w-[220px] truncate px-4 py-3 text-slate-600" title={order.customer_contact}>{order.customer_contact || "Không lưu"}</td>
                  <td className="max-w-[310px] px-4 py-3"><p className="line-clamp-2 font-medium text-ink">{order.product_name}</p>{order.warranty_policy_snapshot ? <p className="mt-1 text-xs text-slate-400">{order.warranty_policy_snapshot}</p> : null}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-bold text-emerald-700">{formatCurrency(order.sell_price)}</td>
                  <td className="whitespace-nowrap px-4 py-3"><Badge tone={getOrderStatusTone(order.status)}>{getOrderStatusLabel(order.status)}</Badge></td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatDateTime(order.created_at)}</td>
                  <td className="px-4 py-3 text-right"><LinkButton className="h-9 px-3" href={`/admin/orders/${order.order_code}`} prefetch={false} variant="secondary"><Eye size={14} />Chi tiết</LinkButton></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
          <span>Hiển thị {filteredOrders.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1}-{Math.min(currentPage * PAGE_SIZE, filteredOrders.length)} / {filteredOrders.length} đơn hàng</span>
          <div className="flex items-center gap-1"><button aria-label="Trang trước" className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white disabled:opacity-40" disabled={currentPage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} type="button"><ChevronLeft size={16} /></button>{Array.from({ length: totalPages }, (_, index) => index + 1).slice(Math.max(0, currentPage - 3), Math.max(5, currentPage + 2)).map((item) => <button className={cn("grid h-9 min-w-9 place-items-center rounded-md border px-2 font-semibold", item === currentPage ? "border-amber-500 bg-amber-50 text-amber-700" : "border-transparent text-slate-600 hover:bg-slate-100")} key={item} onClick={() => setPage(item)} type="button">{item}</button>)}<button aria-label="Trang sau" className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white disabled:opacity-40" disabled={currentPage === totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} type="button"><ChevronRight size={16} /></button></div>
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
