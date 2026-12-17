import { ArrowLeft, ExternalLink, PackageCheck } from "lucide-react";
import Link from "next/link";
import { WarrantyDetails } from "@/components/shop/WarrantyDetails";
import { notFound } from "next/navigation";
import { AdminSupportCaseActions } from "@/components/admin/support/AdminSupportCaseActions";
import { CopyButton } from "@/components/shop/CopyButton";
import { Badge } from "@/components/ui/Badge";
import { getAdminSupportCaseDetail } from "@/lib/db/support-cases";
import {
  eligibilityLabels,
  eligibilityTones,
  eventLabels,
  formatSupportDate,
  issueLabels,
  statusLabels,
  statusTones,
} from "@/lib/support-cases/display";
import { formatCurrency } from "@/lib/utils";
import type { AdminSupportCaseDetail } from "@/types";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

function DataRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return <div className="border-b border-slate-100 py-3 last:border-0"><dt className="text-xs font-semibold uppercase text-slate-400">{label}</dt><dd className={`mt-1 text-sm font-semibold text-slate-900 ${mono ? "font-mono" : ""}`}>{value || "—"}</dd></div>;
}

function fulfillmentLabel(history: AdminSupportCaseDetail["fulfillment_history"], index: number) {
  if (history[index]?.record_type === "ORIGINAL") return "Giao lần đầu";
  const sequence = history.slice(0, index + 1).filter((item) => item.record_type === "REPLACEMENT").length;
  return `Thay thế lần ${Math.max(1, sequence)}`;
}

export default async function AdminSupportDetailPage({ params }: { params: Promise<{ caseCode: string }> }) {
  await requireAdminPagePermission("support.read");
  const { caseCode } = await params;
  const detail = await getAdminSupportCaseDetail(caseCode);
  if (!detail) notFound();
  const source = detail.source;
  const targetIndex = detail.fulfillment_history.findIndex((item) => item.id === source.fulfillment_record_id);
  const sourceType = targetIndex >= 0 ? fulfillmentLabel(detail.fulfillment_history, targetIndex) : "Chưa xác định";

  return <div className="space-y-4">
    <header className="border-b border-slate-200 pb-4">
      <Link className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-900" href="/admin/support"><ArrowLeft size={16} />Hỗ trợ & Bảo hành</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3"><div><p className="font-mono text-sm text-slate-500">{detail.case.case_code}</p><h1 className="mt-1 text-2xl font-bold text-slate-950">{issueLabels[detail.case.issue_type]}</h1><p className="mt-1 text-xs text-slate-500">Tạo {formatSupportDate(detail.case.created_at)} · Cập nhật {formatSupportDate(detail.case.updated_at)}</p></div><Badge tone={statusTones[detail.case.status]}>{statusLabels[detail.case.status]}</Badge></div>
    </header>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
      <main className="space-y-4">
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Yêu cầu của khách</h2><dl className="mt-3"><DataRow label="Loại yêu cầu" value={detail.case.request_kind === "WARRANTY" ? "Bảo hành" : "Hỗ trợ"} /><DataRow label="Vấn đề" value={issueLabels[detail.case.issue_type]} /><DataRow label="Mô tả" value={<p className="whitespace-pre-wrap font-normal leading-6">{detail.case.description}</p>} /><DataRow label="Gửi lúc" value={formatSupportDate(detail.case.created_at)} /></dl></section>
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Khách hàng & Đơn hàng</h2><dl className="mt-3 grid gap-x-6 md:grid-cols-2"><DataRow label="Khách hàng" value={detail.order.customer_name || "Khách vãng lai"} /><DataRow label="Liên hệ" value={detail.order.customer_contact || "Không lưu"} /><DataRow label="Mã đơn" mono value={<Link className="text-blue-700 hover:underline" href={`/admin/orders/${encodeURIComponent(detail.order.order_code)}`}>{detail.order.order_code}</Link>} /><DataRow label="Sản phẩm" value={detail.order.product_name} /><DataRow label="Giá bán" value={formatCurrency(detail.order.sell_price)} /><DataRow label="Ngày giao" value={formatSupportDate(detail.order.delivered_at)} /><DataRow label="Trạng thái đơn" value={detail.order.status} /></dl></section>
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Lịch sử hàng đã giao</h2><div className="mt-4 space-y-3">{detail.fulfillment_history.map((record, index) => <div className={`rounded-md border p-4 ${record.id === source.fulfillment_record_id ? "border-amber-300 bg-amber-50" : "border-slate-200"}`} key={record.id}><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase text-slate-500">{fulfillmentLabel(detail.fulfillment_history, index)}</p><p className="mt-1 font-bold text-slate-900">{record.provider_product_name || detail.order.product_name}</p><p className="mt-1 text-sm text-slate-500">{record.provider_name || "Nguồn không xác định"} · {formatSupportDate(record.delivered_at)}</p>{record.inventory_display_hint ? <p className="mt-2 font-mono text-xs text-slate-600">Mục kho: {record.inventory_display_hint}</p> : null}{record.replacement_reason ? <p className="mt-1 text-xs text-slate-500">Lý do: {record.replacement_reason}</p> : null}</div><p className="font-bold text-slate-900">{formatCurrency(record.cost_price)}</p></div></div>)}</div></section>
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-soft"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Timeline</h2><ol className="mt-4 space-y-4">{detail.events.map((event) => <li className="relative border-l-2 border-slate-200 pl-5" key={event.id}><span className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-slate-500" /><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-slate-900">{eventLabels[event.event_type]}</p><Badge tone={event.visibility === "CUSTOMER" ? "blue" : "gray"}>{event.visibility === "CUSTOMER" ? "Khách thấy" : "Nội bộ"}</Badge></div>{event.message ? <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{event.message}</p> : null}<p className="mt-1 text-xs text-slate-400">{formatSupportDate(event.created_at)} · {event.actor_type}</p></li>)}</ol></section>
      </main>
      <aside className="space-y-4">
        <AdminSupportCaseActions caseCode={detail.case.case_code} fulfillmentType={detail.order.fulfillment_type} orderStatus={detail.order.status} originalCost={source.cost_price} status={detail.case.status} />
        <section className="rounded-lg border border-amber-300 bg-amber-50 p-4 shadow-soft"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-bold uppercase tracking-wide text-amber-800">Nguồn thực tế đã giao</h2>{source.provider_archived ? <Badge tone="gray">Đã ngừng sử dụng</Badge> : null}</div><dl className="mt-3"><DataRow label="Kho" value={source.provider_name} /><DataRow label="Sản phẩm nguồn" value={source.provider_product_name} /><DataRow label="External Product ID" mono value={source.external_product_id ? <span className="inline-flex items-center gap-2">{source.external_product_id}<CopyButton label="Copy" value={source.external_product_id} /></span> : null} /><DataRow label="Provider Order ID" mono value={source.provider_order_id ? <span className="inline-flex items-center gap-2">{source.provider_order_id}<CopyButton label="Copy" value={source.provider_order_id} /></span> : null} /><DataRow label="Giá vốn" value={source.cost_price == null ? "—" : formatCurrency(source.cost_price)} /><DataRow label="Giao lúc" value={formatSupportDate(source.delivered_at)} /><DataRow label="Loại" value={sourceType} /></dl></section>
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Bảo hành</h2><div className="mt-3"><Badge tone={eligibilityTones[detail.case.eligibility_status]}>{eligibilityLabels[detail.case.eligibility_status]}</Badge></div><WarrantyDetails terms={detail.order.warranty_terms_snapshot} policy={detail.order.warranty_policy_snapshot} /><dl className="mt-2"><DataRow label="Chính sách lúc mua" value={detail.order.warranty_policy_snapshot} /><DataRow label="Bắt đầu" value={formatSupportDate(detail.order.warranty_started_at)} /><DataRow label="Hết hạn" value={detail.order.warranty_expires_at ? formatSupportDate(detail.order.warranty_expires_at) : detail.order.warranty_policy_snapshot?.toLowerCase().includes("full") ? "Không giới hạn theo thời gian" : "Cần kiểm tra"} /></dl></section>
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft"><h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Liên hệ kho</h2>{source.support_contact ? <div className="mt-3"><p className="text-xs font-semibold uppercase text-slate-400">{source.support_contact.channel}</p><p className="mt-1 font-semibold text-slate-900">{source.support_contact.label}</p><p className="mt-1 break-all text-sm text-slate-600">{source.support_contact.value || source.support_contact.url}</p><div className="mt-3 flex flex-wrap gap-2">{source.support_contact.url ? <a className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold" href={source.support_contact.url} rel="noreferrer" target="_blank">Mở liên hệ<ExternalLink size={14} /></a> : null}{source.support_contact.value || source.support_contact.url ? <CopyButton label="Copy" value={source.support_contact.value || source.support_contact.url || ""} /> : null}</div></div> : <p className="mt-3 text-sm text-slate-500">Chưa cấu hình liên hệ hỗ trợ cho nguồn này.</p>}</section>
        {detail.replacements.length ? <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft"><h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><PackageCheck size={16} />Các lần cấp thay thế</h2><div className="mt-3 space-y-3">{detail.replacements.map((replacement) => <div className="rounded-md bg-slate-50 p-3 text-sm" key={replacement.id}><p className="font-bold">Lần {replacement.sequence_number} · {replacement.status}</p><p className="mt-1 text-slate-600">{replacement.replacement_source_type === "LOCAL_INVENTORY" ? "Kho tài khoản nội bộ" : replacement.provider_name_snapshot} · {formatCurrency(replacement.cost_price_snapshot)}</p>{replacement.reason ? <p className="mt-1 text-slate-500">Lý do: {replacement.reason}</p> : null}{replacement.last_error_safe ? <p className="mt-1 text-red-600">{replacement.last_error_safe}</p> : null}</div>)}</div></section> : null}
      </aside>
    </div>
  </div>;
}
