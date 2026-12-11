import { ArrowLeft, FileText, QrCode, SearchX, TriangleAlert } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { CopyButton } from "@/components/shop/CopyButton";
import { FormattedProductDescription } from "@/components/shop/FormattedProductDescription";
import { PayOSCreatePaymentButton } from "@/components/shop/PayOSCreatePaymentButton";
import { PayOSPaymentWatcher } from "@/components/shop/PayOSPaymentWatcher";
import { VintageOrderTimeline } from "@/components/shop/VintageOrderTimeline";
import { ShopContactFooter } from "@/components/shop/ShopContactFooter";
import styles from "@/components/shop/payment.module.css";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { getPaymentSettings, getPublicOrderByCode } from "@/lib/db";
import { formatCurrency, getOrderStatusLabel } from "@/lib/utils";

async function qrImageSrc(qrCode: string | null) {
  if (!qrCode) return "";
  if (qrCode.startsWith("http") || qrCode.startsWith("data:image")) return qrCode;

  return QRCode.toDataURL(qrCode, {
    color: { dark: "#15120f", light: "#ffffff" },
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
  searchParams: Promise<{ access?: string; cancelled?: string }>;
}) {
  const [{ code }, query] = await Promise.all([params, searchParams]);
  const accessToken = query.access?.trim() || null;
  const [order, support] = await Promise.all([
    getPublicOrderByCode(code, await getOrderAuthorization(undefined, accessToken, code)),
    getPaymentSettings(),
  ]);

  if (!order) {
    return (
      <main className={styles.page}>
        <VintageFrame />
        <div className={styles.notFoundWrap}>
          <section className={`${styles.paper} ${styles.notFound}`}>
            <div className={styles.paperContent}>
              <SearchX className={styles.emptyIcon} size={44} />
              <h1 className={styles.notFoundTitle}>Không tìm thấy đơn hàng</h1>
              <p className={styles.emptyText}>Mã đơn không tồn tại hoặc bạn không có quyền truy cập đơn này.</p>
              <Link className={styles.backLink} href="/">
                <ArrowLeft size={16} />
                Về trang chủ
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const isPayOS = order.payment_provider === "PAYOS" || Boolean(order.payos_checkout_url);
  const qrSrc = await qrImageSrc(order.payos_qr_code);
  const deliveryContent = typeof order.delivery_data?.content === "string" ? order.delivery_data.content : "";
  const isAwaitingPayment = order.status === "CHO_THANH_TOAN";
  const isCancelled = order.status === "DA_HUY";
  const isDelivered = order.status === "DA_GIAO_HANG";
  const isPaid =
    order.payment_status === "PAID" ||
    Boolean(order.paid_at) ||
    order.status === "CHO_XU_LY_THU_CONG" ||
    order.status === "DA_THANH_TOAN" ||
    order.status === "DANG_XU_LY";

  const paymentSummaryRows = [
    ["Mã đơn", order.order_code],
    ["Sản phẩm", order.product_name],
    ...(order.customer_note
      ? [["Ghi chú của bạn", order.customer_note]]
      : []),
    ...(order.warranty_policy_snapshot
      ? [["Bảo hành", order.warranty_policy_snapshot]]
      : []),
    ...(order.discount_amount > 0
      ? [
          ["Giá sản phẩm", formatCurrency(order.list_price)],
          [`Voucher ${order.voucher_code ?? ""}`.trim(), `-${formatCurrency(order.discount_amount)}`],
        ]
      : []),
    ["Tổng thanh toán", formatCurrency(order.final_amount)],
    ["Nội dung chuyển khoản", order.payment_content],
    ["Trạng thái", getOrderStatusLabel(order.status)],
  ];

  return (
    <main className={styles.page}>
      <VintageFrame />
      <div className={styles.container}>
        <Link className={styles.backLink} href="/">
          <ArrowLeft size={16} />
          Về trang chủ
        </Link>

        <div className={styles.layout}>
          <section className={`${styles.paper} ${styles.summary}`}>
            <div className={styles.paperContent}>
              <p className={styles.eyebrow}>
                {isAwaitingPayment
                  ? "Phiếu thanh toán"
                  : isCancelled
                    ? "Đơn hàng đã hủy"
                    : isDelivered
                      ? "Đơn hoàn tất"
                      : "Đã thanh toán"}
              </p>
              <h1 className={styles.title}>
                {isAwaitingPayment
                  ? "Thanh toán đơn"
                  : isCancelled
                    ? "Thông tin đơn"
                    : isDelivered
                      ? "Nhận hàng"
                      : "Đang xử lý đơn"}
              </h1>
              <span className={styles.orderCode}>{order.order_code}</span>

              {query.cancelled ? (
                <p className={styles.cancelledNotice}>
                  Giao dịch trước chưa hoàn tất. Bạn có thể quét lại mã QR nếu đơn vẫn đang chờ thanh toán.
                </p>
              ) : null}

              <dl className={styles.summaryRows}>
                {paymentSummaryRows.map(([label, value]) => (
                  <div className={styles.summaryRow} key={label}>
                    <dt className={styles.rowLabel}>{label}</dt>
                    <dd className={styles.rowValue}>{value}</dd>
                  </div>
                ))}
              </dl>

              {order.product_description ? (
                <section className={styles.descriptionSection}>
                  <div className={styles.descriptionHeader}>
                    <FileText className={styles.descriptionIcon} size={15} />
                    <h2 className={styles.descriptionTitle}>Mô tả &amp; Hướng dẫn sản phẩm</h2>
                  </div>
                  <FormattedProductDescription
                    className={styles.descriptionBody}
                    value={order.product_description}
                  />
                </section>
              ) : null}

              <p className={styles.notice}>
                {isCancelled
                  ? "Đơn hàng này đã bị hủy. Nếu bạn đã chuyển khoản hoặc cần hỗ trợ đối soát, vui lòng liên hệ admin kèm mã đơn."
                  : isDelivered
                    ? "Cảm ơn bạn đã mua hàng! Nếu có sự cố về tài khoản, hãy liên hệ admin để được hỗ trợ bảo hành."
                    : isPaid
                      ? "Đã xác nhận thanh toán thành công. Shop đang xử lý và sẽ sớm bàn giao tài khoản cho bạn."
                      : "Sau khi thanh toán thành công, shop sẽ tự xác nhận giao dịch và bắt đầu xử lý giao hàng."}
              </p>
            </div>
          </section>

          <section className={`${styles.paper} ${styles.paymentPanel}`}>
            <div className={`${styles.paperContent} ${styles.paymentContent}`}>
              {isPayOS && order.payos_checkout_url && order.status === "CHO_THANH_TOAN" ? (
                <>
                  <header className={styles.paymentHeader}>
                    <div>
                      <p className={styles.eyebrow}>Quét mã ngân hàng</p>
                      <h2 className={styles.paymentTitle}>Thanh toán chính xác</h2>
                    </div>
                    <strong className={styles.paymentAmount}>{formatCurrency(order.sell_price)}</strong>
                  </header>

                  {qrSrc ? (
                    <div className={styles.qrArea}>
                      <div className={styles.qrFrame}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img alt={`QR thanh toán ${order.order_code}`} className={styles.qrImage} src={qrSrc} />
                      </div>
                    </div>
                  ) : (
                    <div className={styles.emptyState}>
                      <div className={styles.emptyInner}>
                        <QrCode className={styles.emptyIcon} size={42} />
                        <p className={styles.emptyText}>Mã QR đang được tạo. Vui lòng thử lại sau ít giây.</p>
                      </div>
                    </div>
                  )}

                  <p className={styles.paymentHelp}>
                    Không sửa số tiền hoặc nội dung chuyển khoản được ngân hàng điền từ mã QR.
                  </p>
                  <PayOSPaymentWatcher accessToken={accessToken} appearance="paper" orderCode={order.order_code} />

                  <div className="mt-6 border-t border-[rgba(83,58,39,0.2)] pt-4">
                    <p className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#725c49]">
                      Tiến trình đơn hàng
                    </p>
                    <VintageOrderTimeline compact order={order} />
                  </div>
                </>
              ) : order.status === "CHO_THANH_TOAN" ? (
                <div className="flex h-full flex-col justify-between py-2">
                  <div className={styles.emptyState}>
                    <div className={styles.emptyInner}>
                      <QrCode className={styles.emptyIcon} size={48} />
                      <h2 className={styles.emptyTitle}>Chưa có mã thanh toán</h2>
                      <p className={styles.emptyText}>Đơn đã được tạo. Tạo lại mã QR để tiếp tục thanh toán.</p>
                      <div className={styles.buttonSlot}>
                        <PayOSCreatePaymentButton accessToken={accessToken} appearance="paper" orderCode={order.order_code} />
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 border-t border-[rgba(83,58,39,0.2)] pt-4">
                    <VintageOrderTimeline compact order={order} />
                  </div>
                </div>
              ) : order.status === "DA_HUY" ? (
                <div className="flex h-full flex-col justify-between">
                  <div className={styles.emptyState}>
                    <div className={styles.emptyInner}>
                      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#8c4037]/10 text-[#8c4037]">
                        <TriangleAlert size={32} />
                      </div>
                      <h2 className={styles.emptyTitle}>Đơn hàng đã hủy</h2>
                      <p className={styles.emptyText}>
                        Đơn hàng này đã hết hạn thanh toán hoặc đã bị hủy. Vui lòng không chuyển khoản thêm lần nữa. Nếu bạn đã chuyển khoản, hãy liên hệ admin kèm mã đơn để được kiểm tra và hỗ trợ.
                      </p>
                    </div>
                  </div>

                  <div className="my-4 rounded-lg border border-[#b99b6d]/40 bg-[#fff9ee]/80 p-4 shadow-sm">
                    <p className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#725c49]">
                      Lịch sử tiến trình
                    </p>
                    <VintageOrderTimeline order={order} />
                  </div>

                  <div className={styles.buttonSlot}>
                    <Link
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[#874b35] bg-[#874b35] px-5 text-sm font-bold text-[#f1e5cf] transition hover:bg-[#2c231b]"
                      href="/"
                    >
                      Về trang chủ
                    </Link>
                  </div>
                </div>
              ) : order.status === "DA_GIAO_HANG" ? (
                <div className="flex h-full flex-col">
                  <header className={styles.paymentHeader}>
                    <div>
                      <p className={styles.eyebrow}>Hoàn tất đơn hàng</p>
                      <h2 className={styles.paymentTitle}>Đã giao hàng thành công</h2>
                    </div>
                    <span className="rounded-full border border-emerald-600/30 bg-emerald-50 px-3 py-1 font-mono text-xs font-bold text-emerald-800">
                      Đã bàn giao
                    </span>
                  </header>

                  {deliveryContent ? (
                    <div className="my-4 text-left">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#725c49]">
                          Nội dung tài khoản
                        </span>
                        <CopyButton label="Sao chép" value={deliveryContent} />
                      </div>
                      <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-md border border-[#c29b88]/60 bg-[#fff9ee] p-3.5 font-mono text-sm leading-6 text-[#2c231b]">
                        {deliveryContent}
                      </pre>
                    </div>
                  ) : null}

                  <div className="my-4 rounded-lg border border-[#b99b6d]/40 bg-[#fff9ee]/80 p-4 shadow-sm">
                    <p className="mb-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[#725c49]">
                      Tiến trình đơn hàng
                    </p>
                    <VintageOrderTimeline order={order} />
                  </div>

                  <div className="mt-auto pt-3 border-t border-[rgba(83,58,39,0.2)]">
                    <Link
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[#874b35] bg-[#874b35] px-5 text-sm font-bold text-[#f1e5cf] transition hover:bg-[#2c231b]"
                      href="/"
                    >
                      Về trang chủ
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  <header className={styles.paymentHeader}>
                    <div>
                      <p className={styles.eyebrow}>Tiến độ đơn hàng</p>
                      <h2 className={styles.paymentTitle}>{getOrderStatusLabel(order.status)}</h2>
                    </div>
                    <span className="rounded-full border border-[#874b35]/30 bg-[#874b35]/10 px-3 py-1 font-mono text-xs font-bold text-[#874b35]">
                      Đã nhận tiền
                    </span>
                  </header>

                  <p className="mt-3 text-sm leading-6 text-[#5b4434]">
                    Shop đã tiếp nhận đơn và xác nhận thanh toán. Đang trong quá trình xử lý giao hàng cho quý khách.
                  </p>

                  <div className="my-5 rounded-lg border border-[#b99b6d]/40 bg-[#fff9ee]/80 p-5 shadow-sm">
                    <p className="mb-4 font-mono text-xs font-bold uppercase tracking-wider text-[#725c49]">
                      Tiến trình đơn hàng
                    </p>
                    <VintageOrderTimeline order={order} />
                  </div>

                  <div className="mt-auto pt-3 border-t border-[rgba(83,58,39,0.2)]">
                    <Link
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[#874b35] bg-[#874b35] px-5 text-sm font-bold text-[#f1e5cf] transition hover:bg-[#2c231b]"
                      href="/"
                    >
                      Về trang chủ
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
        <ShopContactFooter support={support} />
      </div>
    </main>
  );
}
