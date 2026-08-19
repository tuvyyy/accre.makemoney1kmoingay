import { ArrowLeft, QrCode, SearchX } from "lucide-react";
import Link from "next/link";
import { PayOSCreatePaymentButton } from "@/components/shop/PayOSCreatePaymentButton";
import { PayOSPaymentWatcher } from "@/components/shop/PayOSPaymentWatcher";
import { getPublicOrderByCode } from "@/lib/db";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { formatCurrency, getOrderStatusLabel } from "@/lib/utils";
import QRCode from "qrcode";

async function qrImageSrc(qrCode: string | null) {
  if (!qrCode) {
    return "";
  }

  if (qrCode.startsWith("http") || qrCode.startsWith("data:image")) {
    return qrCode;
  }

  return QRCode.toDataURL(qrCode, {
    color: { dark: "#0a0f1c", light: "#ffffff" },
    errorCorrectionLevel: "M",
    margin: 2,
    width: 360,
  });
}

export default async function PaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ cancelled?: string }>;
}) {
  const [{ code }, query] = await Promise.all([params, searchParams]);
  const order = await getPublicOrderByCode(code, await getOrderAuthorization());

  if (!order) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#0a0f1c] px-5 text-[#f4ecdc]">
        <div className="max-w-md text-center">
          <SearchX className="mx-auto text-[#ff5c39]" size={44} />
          <h1 className="mt-5 text-4xl font-semibold">Không tìm thấy đơn</h1>
          <Link className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#ff5c39]" href="/">
            <ArrowLeft size={16} />
            Về trang chủ
          </Link>
        </div>
      </main>
    );
  }

  const isPayOS = order.payment_provider === "PAYOS" || Boolean(order.payos_checkout_url);
  const qrSrc = await qrImageSrc(order.payos_qr_code);
  const paymentSummaryRows = [
    ["Mã đơn", order.order_code],
    ["Sản phẩm", order.product_name],
    ...(order.discount_amount > 0
      ? [
          ["Giá sản phẩm", formatCurrency(order.list_price)],
          [
            `Voucher ${order.voucher_code ?? ""}`.trim(),
            `-${formatCurrency(order.discount_amount)}`,
          ],
        ]
      : []),
    ["Tổng thanh toán", formatCurrency(order.final_amount)],
    ["Nội dung/mã đơn", order.payment_content],
    ["Trạng thái", getOrderStatusLabel(order.status)],
  ];

  return (
    <main className="min-h-screen bg-[#0a0f1c] px-5 py-8 text-[#f4ecdc]">
      <div className="mx-auto max-w-6xl">
        <Link
          className="inline-flex items-center gap-2 text-sm font-bold text-[#f4ecdc]/58 transition hover:text-[#ff5c39]"
          href={`/order/${order.order_code}`}
        >
          <ArrowLeft size={16} />
          Quay lại đơn hàng
        </Link>

        <div className="mt-8 grid items-stretch gap-6 lg:grid-cols-2">
          <section className="rounded-lg border border-[#f4ecdc]/12 bg-[#0d1424] p-6 shadow-[0_30px_90px_rgba(0,0,0,0.24)] sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#ff5c39]">
              Thanh toán QR
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight">
              Thanh toán đơn {order.order_code}
            </h1>

            {query.cancelled ? (
              <p className="mt-4 rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-sm text-amber-100">
                Giao dịch trước chưa hoàn tất. Bạn có thể quét lại mã QR nếu đơn vẫn đang chờ thanh toán.
              </p>
            ) : null}

            <div className="mt-6 grid gap-3 text-sm">
              {paymentSummaryRows.map(([label, value]) => (
                <div className="rounded-xl border border-[#f4ecdc]/10 bg-[#f4ecdc]/[0.06] p-4" key={label}>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#f4ecdc]/42">
                    {label}
                  </p>
                  <p className="mt-1 break-words font-semibold text-[#f4ecdc]">{value}</p>
                </div>
              ))}
            </div>

            <p className="mt-5 rounded-xl border border-[#ff5c39]/25 bg-[#ff5c39]/10 p-4 text-sm leading-6 text-[#f4ecdc]/75">
              Sau khi thanh toán thành công, shop sẽ xác nhận giao dịch và xử lý giao hàng.
            </p>
          </section>

          <section className="flex min-h-full flex-col rounded-lg border border-[#f4ecdc]/12 bg-[#0d1424] p-6 shadow-[0_30px_90px_rgba(0,0,0,0.24)] sm:p-7">
            {isPayOS && order.payos_checkout_url && order.status === "CHO_THANH_TOAN" ? (
              <div className="flex h-full flex-col">
                <div className="border-b border-[#f4ecdc]/10 pb-5">
                  <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#ff5c39]">Quét mã ngân hàng</p>
                  <div className="mt-2 flex items-end justify-between gap-4">
                    <h2 className="text-2xl font-bold">Thanh toán chính xác</h2>
                    <strong className="text-xl">{formatCurrency(order.sell_price)}</strong>
                  </div>
                </div>
                {qrSrc ? (
                  <div className="grid flex-1 place-items-center py-6">
                  <div className="aspect-square w-full max-w-[390px] rounded-xl bg-white p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt={`QR thanh toán ${order.order_code}`}
                      className="h-full w-full object-contain"
                      src={qrSrc}
                    />
                  </div>
                  </div>
                ) : (
                  <div className="grid min-h-72 place-items-center rounded-3xl border border-dashed border-[#f4ecdc]/18 p-6 text-center text-[#f4ecdc]/55">
                    <div>
                      <QrCode className="mx-auto mb-3 text-[#ff5c39]" size={42} />
                      Mã QR thanh toán đang được tạo. Vui lòng thử lại sau ít giây.
                    </div>
                  </div>
                )}
                <p className="border-t border-[#f4ecdc]/10 pt-5 text-center text-sm leading-6 text-[#f4ecdc]/58">
                  Không sửa số tiền hoặc nội dung chuyển khoản được ngân hàng điền từ mã QR.
                </p>
                {order.status === "CHO_THANH_TOAN" ? <PayOSPaymentWatcher orderCode={order.order_code} /> : null}
              </div>
            ) : order.status === "CHO_THANH_TOAN" ? (
              <div className="grid min-h-96 place-items-center text-center">
                <div className="max-w-sm">
                  <QrCode className="mx-auto text-[#ff5c39]" size={48} />
                  <h2 className="mt-4 text-2xl font-bold">Chưa có mã thanh toán</h2>
                  <p className="mt-2 text-sm leading-6 text-[#f4ecdc]/60">
                    Đơn đã được tạo. Bấm bên dưới để tạo lại mã QR thanh toán.
                  </p>
                  <div className="mt-6">
                    <PayOSCreatePaymentButton orderCode={order.order_code} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid min-h-96 place-items-center text-center">
                <div className="max-w-sm">
                  <h2 className="text-2xl font-bold">{getOrderStatusLabel(order.status)}</h2>
                  <p className="mt-2 text-sm leading-6 text-[#f4ecdc]/60">
                    Đơn này không còn ở trạng thái chờ thanh toán nên không tạo payment link mới.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
