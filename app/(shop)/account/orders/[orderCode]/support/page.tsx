import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SupportCreateForm } from "@/components/shop/support/SupportCreateForm";
import { getCustomerSession } from "@/lib/auth/session";
import { getAccountOrderForCustomer } from "@/lib/db";
import { evaluatePublicOrderWarranty } from "@/lib/support-cases/public-warranty";

export const dynamic = "force-dynamic";

export default async function AccountOrderSupportPage({ params }: { params: Promise<{ orderCode: string }> }) {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  const { orderCode } = await params;
  const order = await getAccountOrderForCustomer(orderCode, session.customer_id);
  if (!order) notFound();
  const eligibility = evaluatePublicOrderWarranty(order);
  return <main className="min-h-screen bg-[#0a0f1c] px-4 py-8 text-[#f4ecdc]"><div className="mx-auto max-w-2xl"><Link className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white" href="/account"><ArrowLeft size={16} />Quay lại đơn hàng</Link><div className="mt-8 rounded-lg border border-white/10 bg-[#0d1424] p-5 sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#ff7457]">Yêu cầu hỗ trợ</p><h1 className="mt-2 text-3xl font-bold">Shop sẽ kiểm tra đơn của bạn</h1><p className="mt-2 text-sm leading-6 text-white/55">Mô tả rõ vấn đề để yêu cầu được xử lý nhanh hơn.</p><div className="mt-7"><SupportCreateForm eligibility={eligibility.status} endpoint="/api/account/support-cases" orderCode={order.order_code} productName={order.product_name} redirectBase="/account/support" /></div></div></div></main>;
}
