import {
  Banknote,
  Box,
  CheckCircle2,
  ChevronLeft,
  CircleDollarSign,
  Clock3,
  ExternalLink,
  PackageCheck,
  ReceiptText,
  ShieldCheck,
  Store,
  UserRound,
  WalletCards,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { AdminFulfillmentActions } from "@/components/admin/AdminFulfillmentActions";
import { AdminDeliveryReveal } from "@/components/admin/AdminDeliveryReveal";
import { AdminOrderEditor } from "@/components/admin/AdminOrderEditor";
import { CopyButton } from "@/components/shop/CopyButton";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import {
  formatCurrency,
  formatDateTime,
  getFulfillmentJobStatusLabel,
  getOrderStatusLabel,
  getOrderStatusTone,
} from "@/lib/utils";
import { countsTowardRevenue } from "@/lib/revenue";
import type { FulfillmentJob, Order, PaymentEvent, Provider } from "@/types";

function deliveryContent(order: Order) {
  const content = order.delivery_data?.content;
  return typeof content === "string" ? content : "";
}

function paymentTone(status: string | null) {
  if (status === "PAID" || status === "MATCHED") return "green" as const;
  if (status === "FAILED" || status === "AMOUNT_MISMATCH" || status === "REFUNDED") return "red" as const;
  if (status === "PENDING") return "amber" as const;
  return "gray" as const;
}

function jobTone(status: string) {
  if (status === "SUCCESS") return "green" as const;
  if (status === "FAILED_SAFE" || status === "UNKNOWN" || status === "FAILED") return "red" as const;
  if (status === "PROCESSING") return "blue" as const;
  return "amber" as const;
}

function Stat({ icon: Icon, label, value, tone = "slate" }: {
  icon: typeof Box;
  label: string;
  value: React.ReactNode;
  tone?: "slate" | "green" | "blue" | "amber";
}) {
  const tones = {
    amber: "bg-amber-50 text-amber-700",
    blue: "bg-blue-50 text-blue-700",
    green: "bg-emerald-50 text-emerald-700",
    slate: "bg-slate-100 text-slate-600",
  };
  return (
    <Card className="flex min-h-24 items-center gap-3 p-4">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-md ${tones[tone]}`}><Icon size={19} /></span>
      <div className="min-w-0"><p className="text-xs font-semibold text-slate-500">{label}</p><div className="mt-1 truncate text-base font-bold text-ink">{value}</div></div>
    </Card>
  );
}

function DataCell({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return <div className="min-w-0 border-b border-slate-100 py-3 last:border-0"><p className="text-xs font-medium text-slate-400">{label}</p><div className={`mt-1 break-words text-sm font-semibold text-ink ${mono ? "font-mono" : ""}`}>{value}</div></div>;
}

export function AdminOrderDetail({
  fulfillmentJobs = [],
  order,
  paymentEvents = [],
  providerName,
  providers,
}: {
  fulfillmentJobs?: FulfillmentJob[];
  order: Order;
  paymentEvents?: PaymentEvent[];
  providerName: string;
  providers: Provider[];
}) {
  const deliveredContent = deliveryContent(order);
  const revenueEligible = countsTowardRevenue(order);
  const latestJob = fulfillmentJobs[0];
  const finalTimelineLabel = order.status === "DA_HOAN_TIEN"
    ? "Đã hoàn tiền"
    : order.status === "DA_HUY" ? "Đã hủy" : "Đã giao hàng";
  const finalTimelineDone = order.status === "DA_GIAO_HANG" || order.status === "DA_HUY" || order.status === "DA_HOAN_TIEN";
  const timeline = [
    { done: true, label: "Tạo đơn hàng", time: order.created_at },
    { done: Boolean(order.paid_at), label: "Thanh toán thành công", time: order.paid_at },
    { done: fulfillmentJobs.length > 0 || order.fulfillment_type === "MANUAL", label: order.fulfillment_type === "MANUAL" ? "Shop tiếp nhận xử lý" : "Kho bắt đầu xử lý", time: latestJob?.created_at ?? null },
    { done: finalTimelineDone, label: finalTimelineLabel, time: finalTimelineDone ? order.updated_at : null },
  ];

  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-soft" aria-label="Điều hướng đơn hàng">
        <Link className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 px-3 font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-ink" href="/admin/orders">
          <ChevronLeft size={15} />
          Quay lại
        </Link>
        <span className="hidden h-6 w-px bg-slate-200 sm:block" />
        <span className="text-slate-500">Mã đơn</span>
        <strong className="font-mono text-ink">{order.order_code}</strong>
        <CopyButton label="Sao chép" value={order.order_code} />
        <AdminOrderEditor order={order} providers={providers} />
        <Badge className="ml-auto w-fit px-3 py-1.5" tone={getOrderStatusTone(order.status)}>{getOrderStatusLabel(order.status)}</Badge>
      </nav>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat icon={Box} label="Trạng thái đơn" value={getOrderStatusLabel(order.status)} tone={order.status === "DA_GIAO_HANG" ? "green" : "amber"} />
        <Stat icon={WalletCards} label="Thanh toán" value={order.payment_status ?? "Chưa thanh toán"} tone={order.paid_at ? "green" : "amber"} />
        <Stat icon={Store} label="Kho xử lý" value={providerName} tone="blue" />
        <Stat icon={CircleDollarSign} label="Giá bán" value={formatCurrency(order.sell_price)} />
        <Stat icon={Banknote} label="Lợi nhuận ghi nhận" value={formatCurrency(revenueEligible ? order.profit : 0)} tone={revenueEligible ? "green" : "slate"} />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(280px,0.8fr)]">
        <div className="space-y-4">
          <Card className="p-0">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><ReceiptText className="text-blue-600" size={18} /><h3 className="font-bold text-ink">Tổng quan đơn hàng</h3></div>
            <div className="grid px-5 sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3">
              <div><DataCell label="Loại xử lý" value={order.fulfillment_type === "MANUAL" ? "Shop xử lý thủ công" : "Giao tự động qua API"} /><DataCell label="Nội dung chuyển khoản" mono value={<span className="inline-flex items-center gap-2">{order.payment_content}<CopyButton label="Copy" value={order.payment_content} /></span>} /></div>
              <div><DataCell label="Tạo lúc" value={formatDateTime(order.created_at)} /><DataCell label="Cập nhật lúc" value={formatDateTime(order.updated_at)} /></div>
              <div><DataCell label="Bảo hành" value={order.warranty_policy_snapshot ?? "Không có"} /><DataCell label="Ghi chú khách" value={order.customer_note ?? "Không có"} /></div>
            </div>
          </Card>

          <Card className="p-0">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><UserRound className="text-violet-600" size={18} /><h3 className="font-bold text-ink">Khách hàng và sản phẩm</h3></div>
            <div className="grid px-5 sm:grid-cols-2 sm:gap-x-8">
              <div><DataCell label="Khách hàng" value={order.customer_name} /><DataCell label="Liên hệ nhận hàng" value={order.customer_contact} /></div>
              <div><DataCell label="Sản phẩm" value={order.product_name} /><DataCell label="Kho nguồn" value={providerName} /></div>
            </div>
            <details className="border-t border-slate-200 px-5 py-3 text-sm"><summary className="cursor-pointer font-semibold text-slate-600">Thông tin kỹ thuật</summary><div className="mt-3 grid gap-x-8 sm:grid-cols-2"><DataCell label="Shop product ID" mono value={order.shop_product_id ?? "Không có"} /><DataCell label="Provider product ID" mono value={order.provider_product_id ?? "Không có"} /><DataCell label="Mã sản phẩm ngoài" mono value={order.external_product_id ?? "Không có"} /><DataCell label="Provider ID" mono value={order.provider_id ?? "Không có"} /></div></details>
          </Card>

          <Card className="p-0">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><WalletCards className="text-emerald-600" size={18} /><h3 className="font-bold text-ink">Thanh toán</h3><Badge className="ml-auto" tone={paymentTone(order.payment_status)}>{order.payment_status ?? "Chưa có"}</Badge></div>
            <div className="grid px-5 sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-4"><DataCell label="Nhà cung cấp" value={order.payment_provider ?? "Chuyển khoản"} /><DataCell label="Số tiền" value={formatCurrency(order.paid_amount ?? order.sell_price)} /><DataCell label="Mã payOS" mono value={order.payos_order_code?.toString() ?? "Không có"} /><DataCell label="Thanh toán lúc" value={order.paid_at ? formatDateTime(order.paid_at) : "Chưa thanh toán"} /></div>
            {paymentEvents.length > 0 ? <details className="border-t border-slate-200 px-5 py-3"><summary className="cursor-pointer text-sm font-semibold text-slate-600">{paymentEvents.length} sự kiện thanh toán</summary><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="py-2">Thời gian</th><th>Nguồn</th><th>Số tiền</th><th>Trạng thái</th><th>Lỗi</th></tr></thead><tbody>{paymentEvents.map((event) => <tr className="border-t border-slate-100" key={event.id}><td className="py-2">{formatDateTime(event.created_at)}</td><td>{event.provider_code}</td><td>{formatCurrency(event.amount)}</td><td><Badge tone={paymentTone(event.status)}>{event.status}</Badge></td><td>{event.error_message ?? "-"}</td></tr>)}</tbody></table></div></details> : null}
          </Card>

          <Card className="p-0">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><PackageCheck className="text-amber-600" size={18} /><h3 className="font-bold text-ink">Xử lý và giao hàng</h3></div>
            <div className="p-5"><AdminFulfillmentActions fulfillmentType={order.fulfillment_type} orderCode={order.order_code} paymentProvider={order.payment_provider} status={order.status} /></div>
            {fulfillmentJobs.length > 0 ? <div className="overflow-x-auto border-t border-slate-200 px-5 py-3"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="py-2">Thời gian</th><th>Kho</th><th>Trạng thái</th><th>Lần thử</th><th>Lỗi</th></tr></thead><tbody>{fulfillmentJobs.map((job) => <tr className="border-t border-slate-100" key={job.id}><td className="py-2">{formatDateTime(job.created_at)}</td><td>{job.provider_code ?? providerName}</td><td><Badge tone={jobTone(job.status)}>{getFulfillmentJobStatusLabel(job.status)}</Badge></td><td>{job.attempts}/{job.max_attempts}</td><td>{job.last_error_safe ?? job.last_error ?? "-"}</td></tr>)}</tbody></table></div> : <p className="border-t border-slate-200 px-5 py-4 text-sm text-slate-500">Đơn chưa có tiến trình giao hàng tự động.</p>}
          </Card>

          {order.status === "DA_GIAO_HANG" && deliveredContent ? <Card><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold text-ink">Nội dung đã giao</h3><p className="mt-1 text-sm text-slate-500">Thông tin khách đang nhìn thấy.</p></div><CopyButton label="Copy hàng" value={deliveredContent} /></div><pre className="mt-4 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">{deliveredContent}</pre></Card> : null}
        </div>

        <aside className="space-y-4 xl:sticky xl:top-4">
          <Card><div className="mb-4 flex items-center gap-2"><Zap className="text-amber-500" size={18} /><h3 className="font-bold text-ink">Thao tác nhanh</h3></div><div className="grid gap-2"><CopyButton label="Sao chép mã đơn" value={order.order_code} />{order.payment_provider !== "ADMIN_MANUAL" ? <Link className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-200 text-sm font-semibold text-slate-700 transition hover:bg-slate-50" href={`/order/${order.order_code}`} target="_blank">Mở trang khách <ExternalLink size={14} /></Link> : <p className="rounded-md bg-slate-50 px-3 py-2 text-center text-xs font-semibold text-slate-500">Đơn ghi nhận nội bộ, không có trang khách</p>}<AdminDeliveryReveal delivered={order.status === "DA_GIAO_HANG"} orderCode={order.order_code} /></div></Card>

          <Card><div className="mb-4 flex items-center gap-2"><Clock3 className="text-blue-600" size={18} /><h3 className="font-bold text-ink">Trạng thái và mốc thời gian</h3></div><div className="space-y-0">{timeline.map((item, index) => <div className="relative flex gap-3 pb-5 last:pb-0" key={item.label}>{index < timeline.length - 1 ? <span className={`absolute left-[9px] top-5 h-full w-px ${item.done ? "bg-emerald-300" : "bg-slate-200"}`} /> : null}<span className={`relative z-10 mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${item.done ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-400"}`}>{item.done ? <CheckCircle2 size={13} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}</span><div className="min-w-0"><p className={`text-sm font-semibold ${item.done ? "text-ink" : "text-slate-400"}`}>{item.label}</p><p className="mt-0.5 text-xs text-slate-400">{item.time ? formatDateTime(item.time) : "Đang chờ"}</p></div></div>)}</div></Card>

          <Card><div className="mb-4 flex items-center gap-2"><ShieldCheck className="text-emerald-600" size={18} /><h3 className="font-bold text-ink">Thông tin tài chính</h3></div>{order.discount_amount > 0 ? <><DataCell label="Giá sản phẩm" value={formatCurrency(order.list_price_snapshot)} /><DataCell label={`Voucher ${order.voucher_code_snapshot ?? ""}`.trim()} value={<span className="text-emerald-700">-{formatCurrency(order.discount_amount)}</span>} /></> : null}<DataCell label="Khách thanh toán" value={formatCurrency(order.sell_price)} /><DataCell label="Giá vốn" value={formatCurrency(order.cost_price)} /><DataCell label="Doanh thu ghi nhận" value={formatCurrency(revenueEligible ? order.sell_price : 0)} /><DataCell label="Lợi nhuận ghi nhận" value={<span className={revenueEligible ? "text-emerald-700" : "text-red-600"}>{formatCurrency(revenueEligible ? order.profit : 0)}</span>} /><DataCell label="Phương thức" value={order.payment_provider ?? "Chuyển khoản"} /></Card>
        </aside>
      </div>
    </div>
  );
}
