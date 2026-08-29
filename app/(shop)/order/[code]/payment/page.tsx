import { ArrowLeft, QrCode, SearchX } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { PayOSCreatePaymentButton } from "@/components/shop/PayOSCreatePaymentButton";
import { PayOSPaymentWatcher } from "@/components/shop/PayOSPaymentWatcher";
import styles from "@/components/shop/payment.module.css";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { getPublicOrderByCode } from "@/lib/db";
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
  searchParams: Promise<{ cancelled?: string }>;
}) {
  const [{ code }, query] = await Promise.all([params, searchParams]);
  const order = await getPublicOrderByCode(code, await getOrderAuthorization());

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
  const paymentSummaryRows = [
    ["Mã đơn", order.order_code],
    ["Sản phẩm", order.product_name],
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
        <Link className={styles.backLink} href={`/order/${order.order_code}`}>
          <ArrowLeft size={16} />
          Quay lại đơn hàng
        </Link>

        <div className={styles.layout}>
          <section className={`${styles.paper} ${styles.summary}`}>
            <div className={styles.paperContent}>
              <p className={styles.eyebrow}>Phiếu thanh toán</p>
              <h1 className={styles.title}>Thanh toán đơn</h1>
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

              <p className={styles.notice}>
                Sau khi thanh toán thành công, shop sẽ tự xác nhận giao dịch và bắt đầu xử lý giao hàng.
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
                  <PayOSPaymentWatcher appearance="paper" orderCode={order.order_code} />
                </>
              ) : order.status === "CHO_THANH_TOAN" ? (
                <div className={styles.emptyState}>
                  <div className={styles.emptyInner}>
                    <QrCode className={styles.emptyIcon} size={48} />
                    <h2 className={styles.emptyTitle}>Chưa có mã thanh toán</h2>
                    <p className={styles.emptyText}>Đơn đã được tạo. Tạo lại mã QR để tiếp tục thanh toán.</p>
                    <div className={styles.buttonSlot}>
                      <PayOSCreatePaymentButton appearance="paper" orderCode={order.order_code} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className={styles.emptyState}>
                  <div className={styles.emptyInner}>
                    <h2 className={styles.emptyTitle}>{getOrderStatusLabel(order.status)}</h2>
                    <p className={styles.emptyText}>
                      Đơn này không còn ở trạng thái chờ thanh toán nên không tạo payment link mới.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
