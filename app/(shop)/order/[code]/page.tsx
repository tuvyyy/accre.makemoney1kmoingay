import { ArrowLeft, SearchX, TicketX } from "lucide-react";
import Link from "next/link";
import { OrderProcessingView } from "@/components/shop/OrderProcessingView";
import { getPaymentSettings, getPublicOrderByCode, getSettings } from "@/lib/db";
import { getOrderAuthorization } from "@/lib/auth/order-access";

function DarkState({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <main
      className="grid min-h-screen place-items-center px-5 py-10 text-[#f4ecdc]"
      style={{
        background:
          "radial-gradient(circle at 18% 12%, rgba(255,92,57,0.22), transparent 28rem), radial-gradient(circle at 88% 18%, rgba(244,236,220,0.12), transparent 24rem), #0a0f1c",
        fontFamily: "var(--font-store-sans)",
      }}
    >
      <div className="w-full max-w-xl rounded-[36px] border border-[#f4ecdc]/12 bg-[#0d1424]/92 p-8 text-center shadow-[0_34px_120px_rgba(0,0,0,0.38)]">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/[0.065] text-[#ff5c39]">
          {icon}
        </span>
        <h1 className="mt-6 text-4xl font-semibold tracking-[-0.04em]" style={{ fontFamily: "var(--font-store-serif)" }}>
          {title}
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-7 text-[#f4ecdc]/58">{description}</p>
        <Link
          className="mt-7 inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#ff5c39] px-5 text-sm font-extrabold text-[#0a0f1c] transition hover:-translate-y-0.5 hover:bg-[#ff744f]"
          href="/"
        >
          <ArrowLeft size={16} />
          Về trang chủ
        </Link>
      </div>
    </main>
  );
}

export default async function OrderLookupPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ access?: string | string[] }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const accessToken = typeof query.access === "string" ? query.access : null;
  const [settings, order, paymentSettings] = await Promise.all([
    getSettings(),
    getPublicOrderByCode(code, await getOrderAuthorization(undefined, accessToken, code)),
    getPaymentSettings(),
  ]);

  if (!settings.allow_order_lookup) {
    return (
      <DarkState
        description="Shop đang tạm ngưng tra cứu đơn. Vui lòng liên hệ shop để được hỗ trợ."
        icon={<TicketX size={28} />}
        title="Tra cứu đang tạm khóa"
      />
    );
  }

  if (!order) {
    return (
      <DarkState
        description="Kiểm tra lại mã đơn hoặc liên hệ shop kèm thông tin chuyển khoản."
        icon={<SearchX size={28} />}
        title="Không tìm thấy đơn"
      />
    );
  }

  return (
    <OrderProcessingView
      key={`${order.order_code}-${order.status}`}
      accessToken={accessToken}
      order={order}
      paymentSettings={paymentSettings}
    />
  );
}
