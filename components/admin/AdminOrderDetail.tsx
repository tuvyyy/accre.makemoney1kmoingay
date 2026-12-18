import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  CircleDollarSign,
  Clock3,
  ExternalLink,
  PackageCheck,
  ReceiptText,
  Search,
  Store,
  UserRound,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { AdminDeliveryReveal } from "@/components/admin/AdminDeliveryReveal";
import { AdminFulfillmentActions } from "@/components/admin/AdminFulfillmentActions";
import { AdminOrderEditor } from "@/components/admin/AdminOrderEditor";
import { AdminOrderRefundAction } from "@/components/admin/AdminOrderRefundAction";
import { AdminOrderTimeline } from "@/components/admin/AdminOrderTimeline";
import { CopyButton } from "@/components/shop/CopyButton";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { countsTowardRevenue } from "@/lib/revenue";
import { buildAdminOrderTimeline, type AdminOrderLifecycleData } from "@/lib/admin-order-timeline";
import {
  formatCurrency,
  formatDateTime,
  getFulfillmentJobStatusLabel,
  getOrderStatusLabel,
  getOrderStatusTone,
} from "@/lib/utils";
import type { FulfillmentJob, Order, OrderRefundRecord, PaymentEvent, Provider } from "@/types";

function deliveryContent(order: Order) {
  const content = order.delivery_data?.content;
  return typeof content === "string" ? content : "";
}

function paymentLabel(order: Order) {
  if (order.payment_status === "REFUNDED") return "Đã hoàn tiền";
  return order.paid_at ? "Đã thanh toán" : "Chưa thanh toán";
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

function nextStep(order: Order) {
  if (order.payment_review_required) {
    const label = order.payment_review_reason === "AMOUNT_MISMATCH"
      ? "Thanh toán sai số tiền"
      : order.payment_review_reason === "MULTIPLE_PAYMENT"
        ? "Khách thanh toán nhiều lần"
        : "Tiền đến sau khi đơn kết thúc";
    return { description: "Không giao thêm hàng. Mở trang Thanh toán, kiểm tra giao dịch và chỉ nhập mã hoàn sau khi đã chuyển hoàn thực tế.", label, tone: "red" as const };
  }
  switch (order.status) {
    case "CHO_THANH_TOAN": return { description: "Chưa giao hàng. Kiểm tra lại giao dịch nếu khách báo đã chuyển khoản.", label: "Chờ khách thanh toán", tone: "amber" as const };
    case "DA_THANH_TOAN": return { description: "Thanh toán đã ghi nhận. Kiểm tra đúng sản phẩm và tiến hành giao hàng.", label: "Cần giao hàng", tone: "blue" as const };
    case "DANG_XU_LY":
    case "DANG_GOI_API": return { description: "Hệ thống đang lấy hàng từ nguồn. Chỉ can thiệp nếu tiến trình dừng hoặc báo lỗi.", label: "Đang giao tự động", tone: "blue" as const };
    case "LOI_API": return { description: "Giao tự động thất bại. Thử lại sau khi kiểm tra nguồn hoặc giao thủ công.", label: "Giao hàng bị lỗi", tone: "red" as const };
    case "CHO_XU_LY_THU_CONG": return { description: "Đơn đã sẵn sàng để admin nhập tài khoản, mật khẩu hoặc link giao cho khách.", label: "Cần giao thủ công", tone: "amber" as const };
    case "DA_GIAO_HANG": return { description: "Đơn đã hoàn tất. Chỉ mở dữ liệu giao hàng khi cần hỗ trợ khách.", label: "Đã giao cho khách", tone: "green" as const };
    case "DA_HOAN_TIEN": return { description: "Đơn đã hoàn tiền và không còn được tính doanh thu.", label: "Đã hoàn tiền", tone: "slate" as const };
    default: return { description: "Đơn đã dừng xử lý và không cần giao hàng.", label: "Đơn đã hủy", tone: "slate" as const };
  }
}

function DataCell({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return <div className="min-w-0 rounded-md bg-slate-50 px-3 py-2.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p><div className={`mt-1 break-words text-sm font-semibold text-ink ${mono ? "font-mono" : ""}`}>{value}</div></div>;
}

function CheckItem({ done, label }: { done: boolean; label: string }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${done ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{done ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}{label}</span>;
}

export function AdminOrderDetail({
  fulfillmentJobs = [], lifecycle, order, paymentEvents = [], providerName, providers, refunds = [],
}: {
  fulfillmentJobs?: FulfillmentJob[];
  lifecycle: AdminOrderLifecycleData;
  order: Order;
  paymentEvents?: PaymentEvent[];
  providerName: string;
  providers: Provider[];
  refunds?: OrderRefundRecord[];
}) {
  const deliveredContent = deliveryContent(order);
  const revenueEligible = countsTowardRevenue(order);
  const latestJob = fulfillmentJobs[0];
  const providerOrderId = fulfillmentJobs.find((job) => job.provider_order_id)?.provider_order_id ?? null;
  const refund = refunds[0];
  const canRefund = !order.payment_review_required
    && order.status !== "DA_HOAN_TIEN"
    && order.payment_status !== "REFUNDED"
    && Boolean(order.paid_at)
    && ["PAID", "MATCHED"].includes(order.payment_status ?? "");
  const step = latestJob?.status === "UNKNOWN"
    ? { description: "Không thử lại và không giao thủ công. Tra đơn tại nguồn rồi xác nhận một trong hai kết quả bên dưới.", label: "Cần đối soát kết quả từ nguồn", tone: "red" as const }
    : nextStep(order);
  const needsAction = order.payment_review_required || ["DA_THANH_TOAN", "DANG_XU_LY", "LOI_API", "CHO_XU_LY_THU_CONG"].includes(order.status);
  const timeline = buildAdminOrderTimeline({ lifecycle, latestJob, order, refund });
  const stepTone = {
    amber: "border-amber-200 bg-amber-50 text-amber-950",
    blue: "border-blue-200 bg-blue-50 text-blue-950",
    green: "border-emerald-200 bg-emerald-50 text-emerald-950",
    red: "border-red-200 bg-red-50 text-red-950",
    slate: "border-slate-200 bg-slate-50 text-slate-800",
  }[step.tone];

  return <div className="space-y-4">
    <nav className="flex flex-wrap items-center gap-2" aria-label="Điều hướng đơn hàng">
      <Link className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 hover:text-ink" href="/admin/orders"><ChevronLeft size={15} />Danh sách đơn</Link>
      <span className="text-sm text-slate-400">/</span><strong className="font-mono text-sm text-ink">{order.order_code}</strong><CopyButton label="Sao chép" value={order.order_code} />
      <Badge className="ml-auto px-3 py-1.5" tone={getOrderStatusTone(order.status)}>{getOrderStatusLabel(order.status)}</Badge>
    </nav>

    <section className={`rounded-lg border p-4 sm:p-5 ${stepTone}`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 gap-3">{step.tone === "red" ? <AlertTriangle className="mt-0.5 shrink-0" size={21} /> : <PackageCheck className="mt-0.5 shrink-0" size={21} />}<div><p className="text-xs font-bold uppercase tracking-wider opacity-70">Việc cần làm tiếp theo</p><h1 className="mt-1 text-xl font-bold">{step.label}</h1><p className="mt-1 text-sm leading-6 opacity-80">{step.description}</p></div></div>
        <div className="flex shrink-0 flex-wrap gap-2"><CheckItem done={Boolean(order.paid_at)} label={paymentLabel(order)} /><CheckItem done={Boolean(order.provider_id)} label={providerName} /><CheckItem done={order.status === "DA_GIAO_HANG"} label={order.status === "DA_GIAO_HANG" ? "Đã giao" : "Chưa giao"} /></div>
      </div>
    </section>

    <AdminOrderTimeline steps={timeline} />

    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(290px,0.65fr)]">
      <main className="space-y-4">
        <Card className={needsAction ? "border-blue-200 p-0" : "p-0"} id="order-actions">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><PackageCheck className="text-blue-600" size={18} /><div><h2 className="font-bold text-ink">{order.payment_review_required ? "Đối soát và hoàn tiền" : "Kiểm tra và giao hàng"}</h2><p className="mt-0.5 text-xs text-slate-500">Chỉ các thao tác phù hợp trạng thái hiện tại được hiển thị.</p></div></div>
          <div className="p-4 sm:p-5"><AdminFulfillmentActions fulfillmentJob={latestJob ?? null} fulfillmentStatus={latestJob?.status ?? null} fulfillmentType={order.fulfillment_type} orderCode={order.order_code} quantity={order.quantity ?? 1} paymentProvider={order.payment_provider} paymentReviewRequired={order.payment_review_required} status={order.status} /></div>
        </Card>

        {order.status === "DA_GIAO_HANG" && deliveredContent ? <Card><div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-ink">Nội dung đã giao</h2><p className="mt-1 text-sm text-slate-500">Thông tin khách đang nhìn thấy.</p></div><CopyButton label="Copy hàng" value={deliveredContent} /></div><pre className="mt-4 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">{deliveredContent}</pre></Card> : null}

        <Card className="p-0">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4"><ReceiptText className="text-violet-600" size={18} /><div><h2 className="font-bold text-ink">Thông tin cần để xử lý</h2><p className="mt-0.5 text-xs text-slate-500">Khách nào, mua gì, nhận ở đâu và đã trả bao nhiêu.</p></div></div>
          <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3 sm:p-5"><DataCell label="Khách hàng" value={order.customer_name} /><DataCell label="Liên hệ nhận hàng" value={order.customer_contact || "Không lưu"} /><DataCell label="Sản phẩm" value={order.product_name} /><DataCell label="Số lượng" value={String(order.quantity ?? 1)} /><DataCell label="Kho xử lý" value={providerName} />{providerOrderId ? <DataCell label="Mã đơn tại nguồn" mono value={<span className="inline-flex items-center gap-2">{providerOrderId}<CopyButton label="Copy" value={providerOrderId} /></span>} /> : null}<DataCell label="Khách thanh toán" value={formatCurrency(order.sell_price)} /><DataCell label="Bảo hành" value={order.warranty_policy_snapshot ?? "Không bảo hành"} />{order.customer_note ? <div className="sm:col-span-2 lg:col-span-3"><DataCell label="Ghi chú của khách" value={order.customer_note} /></div> : null}</div>
        </Card>

        <details className="group rounded-lg border border-slate-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4"><Search className="text-slate-400" size={18} /><span className="min-w-0 flex-1"><strong className="block text-sm text-ink">Tra cứu kỹ thuật và lịch sử</strong><small className="mt-0.5 block text-xs text-slate-500">Mở khi cần đối soát thanh toán, API hoặc mã sản phẩm.</small></span><ChevronDown className="text-slate-400 transition group-open:rotate-180" size={17} /></summary>
          <div className="space-y-4 border-t border-slate-200 p-4 sm:p-5">
            <section><h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><WalletCards className="text-emerald-600" size={16} />Thanh toán</h3><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><DataCell label="Trạng thái" value={order.payment_status ?? "Chưa có"} /><DataCell label="Số tiền nhận" value={formatCurrency(order.paid_amount ?? order.sell_price)} /><DataCell label="Nhà cung cấp" value={order.payment_provider ?? "Chuyển khoản"} /><DataCell label="Thanh toán lúc" value={order.paid_at ? formatDateTime(order.paid_at) : "Chưa thanh toán"} /><DataCell label="Nội dung chuyển khoản" mono value={<span className="inline-flex items-center gap-2">{order.payment_content}<CopyButton label="Copy" value={order.payment_content} /></span>} /><DataCell label="Mã payOS" mono value={order.payos_order_code?.toString() ?? "Không có"} /></div></section>
            {paymentEvents.length > 0 ? <details className="rounded-md border border-slate-200"><summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold text-slate-600">{paymentEvents.length} sự kiện thanh toán</summary><div className="overflow-x-auto border-t border-slate-200 px-3 py-2"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="py-2">Thời gian</th><th>Nguồn</th><th>Số tiền</th><th>Trạng thái</th><th>Lỗi</th></tr></thead><tbody>{paymentEvents.map((event) => <tr className="border-t border-slate-100" key={event.id}><td className="py-2">{formatDateTime(event.created_at)}</td><td>{event.provider_code}</td><td>{formatCurrency(event.amount)}</td><td><Badge tone={paymentTone(event.status)}>{event.status}</Badge></td><td>{event.error_message ?? "-"}</td></tr>)}</tbody></table></div></details> : null}
            <section><h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><Store className="text-blue-600" size={16} />Mã nguồn</h3><div className="grid gap-2 sm:grid-cols-2"><DataCell label="Shop product ID" mono value={order.shop_product_id ?? "Không có"} /><DataCell label="Provider product ID" mono value={order.provider_product_id ?? "Không có"} /><DataCell label="Mã sản phẩm ngoài" mono value={order.external_product_id ?? "Không có"} /><DataCell label="Provider ID" mono value={order.provider_id ?? "Không có"} /></div></section>
            {fulfillmentJobs.length > 0 ? <details className="rounded-md border border-slate-200"><summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold text-slate-600">{fulfillmentJobs.length} lần xử lý giao hàng</summary><div className="overflow-x-auto border-t border-slate-200 px-3 py-2"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="py-2">Thời gian</th><th>Kho</th><th>Trạng thái</th><th>Lần thử</th><th>Lỗi</th></tr></thead><tbody>{fulfillmentJobs.map((job) => <tr className="border-t border-slate-100" key={job.id}><td className="py-2">{formatDateTime(job.created_at)}</td><td>{job.provider_code ?? providerName}</td><td><Badge tone={jobTone(job.status)}>{getFulfillmentJobStatusLabel(job.status)}</Badge></td><td>{job.attempts}/{job.max_attempts}</td><td>{job.last_error_safe ?? job.last_error ?? "-"}</td></tr>)}</tbody></table></div></details> : <p className="text-sm text-slate-500">Đơn chưa có lần gọi giao hàng tự động.</p>}
          </div>
        </details>
      </main>

      <aside className="space-y-4 xl:sticky xl:top-4">
        <Card><div className="mb-4 flex items-center gap-2"><UserRound className="text-violet-600" size={18} /><h2 className="font-bold text-ink">Thao tác đơn</h2></div><div className="grid gap-2"><AdminOrderEditor fulfillmentStatus={latestJob?.status ?? null} order={order} providers={providers} />{canRefund ? <AdminOrderRefundAction amount={Number(order.paid_amount ?? order.sell_price)} orderCode={order.order_code} /> : null}{order.payment_provider !== "ADMIN_MANUAL" ? <Link className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50" href={`/order/${order.order_code}`} target="_blank">Mở trang của khách <ExternalLink size={14} /></Link> : null}<AdminDeliveryReveal delivered={order.status === "DA_GIAO_HANG"} orderCode={order.order_code} /></div>{refund ? <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm"><p className="font-bold text-emerald-900">Đã hoàn {formatCurrency(refund.amount)}</p><p className="mt-1 break-all font-mono text-xs text-emerald-800">{refund.external_reference}</p><p className="mt-1 text-xs text-emerald-700">{formatDateTime(refund.recorded_at)}</p></div> : null}</Card>
        <details className="group rounded-lg border border-slate-200 bg-white"><summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-4"><CircleDollarSign className="text-emerald-600" size={18} /><strong className="flex-1 text-sm text-ink">Tài chính đơn hàng</strong><ChevronDown className="text-slate-400 transition group-open:rotate-180" size={16} /></summary><div className="grid gap-2 border-t border-slate-200 p-4"><DataCell label="Giá bán" value={formatCurrency(order.sell_price)} /><DataCell label="Giá vốn" value={formatCurrency(order.cost_price)} /><DataCell label="Lợi nhuận ghi nhận" value={<span className={revenueEligible ? "text-emerald-700" : "text-slate-500"}>{formatCurrency(revenueEligible ? order.profit : 0)}</span>} />{order.discount_amount > 0 ? <DataCell label={`Voucher ${order.voucher_code_snapshot ?? ""}`.trim()} value={`-${formatCurrency(order.discount_amount)}`} /> : null}</div></details>
      </aside>
    </div>
  </div>;
}
