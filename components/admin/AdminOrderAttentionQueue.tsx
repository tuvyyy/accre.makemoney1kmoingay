"use client";

import {
  AlertOctagon,
  ArrowRight,
  CircleAlert,
  Copy,
  PackageCheck,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { getAdminOrderOperation } from "@/lib/admin-order-operations";
import type { AdminOrderListItem } from "@/lib/db/orders";
import { cn, formatCurrency, formatDateTime, getFulfillmentJobStatusLabel, getOrderStatusLabel } from "@/lib/utils";
import type { Provider } from "@/types";

const priorityMeta = {
  CRITICAL: {
    badge: "Khẩn cấp",
    border: "border-red-300",
    icon: AlertOctagon,
    iconClass: "bg-red-100 text-red-700",
    tone: "red" as const,
  },
  HIGH: {
    badge: "Ưu tiên cao",
    border: "border-amber-300",
    icon: CircleAlert,
    iconClass: "bg-amber-100 text-amber-800",
    tone: "amber" as const,
  },
  NORMAL: {
    badge: "Cần xử lý",
    border: "border-blue-200",
    icon: PackageCheck,
    iconClass: "bg-blue-100 text-blue-700",
    tone: "blue" as const,
  },
};

function OperationLine({
  index,
  label,
  strong = false,
  value,
}: {
  index: number;
  label: string;
  strong?: boolean;
  value: string;
}) {
  return <div className="grid gap-1 border-b border-slate-100 pb-3 last:border-0 last:pb-0 sm:grid-cols-[28px_132px_minmax(0,1fr)] sm:items-start">
    <span className="hidden h-6 w-6 place-items-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500 sm:grid">{index}</span>
    <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</dt>
    <dd className={cn("text-sm leading-5 text-slate-700", strong && "font-bold text-ink")}>{value}</dd>
  </div>;
}

export function AdminOrderAttentionQueue({
  items,
  onCopy,
  providers,
}: {
  items: AdminOrderListItem[];
  onCopy: (orderCode: string) => void;
  providers: Provider[];
}) {
  const providerMap = new Map(providers.map((provider) => [provider.id, provider.name]));

  return <div className="divide-y divide-slate-200">
    {items.map((order) => {
      const operation = getAdminOrderOperation(order);
      if (!operation) return null;
      const meta = priorityMeta[operation.priority];
      const Icon = meta.icon;
      const providerName = order.provider_id ? providerMap.get(order.provider_id) ?? "Nguồn không còn hoạt động" : "Chưa gắn nguồn";
      const orderHref = `/admin/orders/${encodeURIComponent(order.order_code)}#order-actions`;
      const actionHref = operation.actionTarget === "PAYMENTS" ? "/admin/payments" : orderHref;

      return <article className={cn("border-l-4 bg-white p-4 sm:p-5", meta.border)} key={order.id}>
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 gap-3">
            <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", meta.iconClass)}><Icon size={19} /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={meta.tone}>{meta.badge}</Badge>
                <strong className="font-mono text-sm text-ink">{order.order_code}</strong>
                <button aria-label={`Sao chép mã đơn ${order.order_code}`} className="text-slate-400 hover:text-ink" onClick={() => onCopy(order.order_code)} type="button"><Copy size={14} /></button>
              </div>
              <h2 className="mt-2 text-lg font-bold text-ink">{operation.title}</h2>
              <p className="mt-1 text-xs text-slate-400">Tạo {formatDateTime(order.created_at)} · Cập nhật {formatDateTime(order.updated_at)}</p>
            </div>
          </div>
          <strong className="shrink-0 text-lg text-ink">{formatCurrency(order.sell_price)}</strong>
        </header>

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(250px,0.55fr)]">
          <dl className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            <OperationLine index={1} label="Vấn đề" strong value={operation.title} />
            <OperationLine index={2} label="Nguyên nhân" value={operation.cause} />
            <OperationLine index={3} label="Hệ thống đã làm" value={operation.systemAction} />
            <OperationLine index={4} label="Admin cần làm" strong value={operation.nextAction} />
          </dl>

          <aside className="flex flex-col rounded-lg border border-slate-200 p-4">
            <div className="flex items-start gap-2"><PackageCheck className="mt-0.5 shrink-0 text-slate-400" size={16} /><div className="min-w-0"><p className="line-clamp-2 text-sm font-bold text-ink">{order.product_name}</p><p className="mt-1 truncate text-xs text-slate-500">{providerName}</p></div></div>
            <div className="mt-3 flex items-start gap-2"><UserRound className="mt-0.5 shrink-0 text-slate-400" size={16} /><div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{order.customer_name}</p><p className="mt-1 truncate text-xs text-slate-500">{order.customer_contact || "Không lưu liên hệ"}</p></div></div>
            <div className="mt-4 grid gap-2">
              <Link className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-ink px-3 text-sm font-bold text-white hover:bg-slate-700" href={actionHref}>{operation.actionLabel}<ArrowRight size={15} /></Link>
              {operation.actionTarget === "PAYMENTS" ? <Link className="inline-flex h-9 items-center justify-center text-sm font-semibold text-slate-600 hover:text-ink" href={orderHref}>Mở chi tiết đơn</Link> : null}
            </div>
          </aside>
        </div>

        <details className="group mt-3 rounded-md border border-slate-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-semibold text-slate-500 hover:text-ink"><ShieldCheck size={14} />Chi tiết kỹ thuật <span className="ml-auto text-slate-300 group-open:hidden">Mở</span><span className="ml-auto hidden text-slate-300 group-open:inline">Đóng</span></summary>
          <dl className="grid gap-2 border-t border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-slate-400">Trạng thái đơn</dt><dd className="mt-1 font-semibold text-slate-700">{getOrderStatusLabel(order.status)}</dd></div>
            <div><dt className="text-slate-400">Thanh toán</dt><dd className="mt-1 font-semibold text-slate-700">{order.payment_status ?? "Chưa có"}</dd></div>
            <div><dt className="text-slate-400">Loại giao</dt><dd className="mt-1 font-semibold text-slate-700">{order.fulfillment_type}</dd></div>
            <div><dt className="text-slate-400">Job gần nhất</dt><dd className="mt-1 font-semibold text-slate-700">{order.latest_fulfillment_status ? getFulfillmentJobStatusLabel(order.latest_fulfillment_status) : "Chưa có"}</dd></div>
            {order.latest_fulfillment_error ? <div className="sm:col-span-2 lg:col-span-4"><dt className="text-slate-400">Lỗi an toàn</dt><dd className="mt-1 break-words font-mono text-slate-700">{order.latest_fulfillment_error}</dd></div> : null}
          </dl>
        </details>
      </article>;
    })}
  </div>;
}
