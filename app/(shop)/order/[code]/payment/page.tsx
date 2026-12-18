import { ArrowLeft, Check, Hourglass, QrCode, SearchX, TriangleAlert } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { CheckoutHelpLine } from "@/components/shop/CheckoutHelpLine";
import { CheckoutFlowBar, CheckoutSteps } from "@/components/shop/CheckoutSteps";
import { CopyButton } from "@/components/shop/CopyButton";
import { OrderAutoRefresh } from "@/components/shop/OrderAutoRefresh";
import { OrderSheet } from "@/components/shop/OrderSummary";
import { PayOSCreatePaymentButton } from "@/components/shop/PayOSCreatePaymentButton";
import { PayOSPaymentWatcher } from "@/components/shop/PayOSPaymentWatcher";
import { supportZaloHref } from "@/components/shop/ShopContactFooter";
import styles from "@/components/shop/checkout.module.css";
import { StorefrontShell } from "@/components/vintage/StorefrontShell";
import { getOrderAuthorization } from "@/lib/auth/order-access";
import { getPaymentSettings, getPublicOrderByCode } from "@/lib/db";
import { formatCurrency, getOrderStatusLabel } from "@/lib/utils";

const SERIF = "var(--font-vintage-heading)";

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

/*
 * Steps III (Thanh toán) and IV (Hoàn tất) of checkout. Same sheets as
 * /checkout/[slug]: the order envelope on the left, the current step on the right.
 */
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
  const zaloHref = supportZaloHref(support);

  if (!order) {
    return (
      <StorefrontShell section="lookup">
        <div className={`${styles.viewport} ${styles.inShell}`}>
          <section className={`${styles.paper} ${styles.lonePaper}`}>
            <div className={styles.paperContent}>
              <div className={styles.statusBlock}>
                <SearchX className={styles.statusIcon} size={40} />
                <h1 className={styles.title} style={{ fontFamily: SERIF }}>Không tìm thấy đơn hàng</h1>
                <p className={styles.subtitle}>Mã đơn không tồn tại hoặc bạn không có quyền truy cập đơn này.</p>
                <Link className={styles.ghostLink} href="/"><ArrowLeft size={16} /> Về trang chủ</Link>
              </div>
            </div>
          </section>
          <CheckoutHelpLine zaloHref={zaloHref} />
        </div>
      </StorefrontShell>
    );
  }

  const isPayOS = order.payment_provider === "PAYOS" || Boolean(order.payos_checkout_url);
  const qrSrc = await qrImageSrc(order.payos_qr_code);
  const deliveryContent = typeof order.delivery_data?.content === "string" ? order.delivery_data.content : "";
  const isAwaitingPayment = order.status === "CHO_THANH_TOAN";
  const isCancelled = order.status === "DA_HUY";
  const isDelivered = order.status === "DA_GIAO_HANG";
  const step = isAwaitingPayment || isCancelled ? 3 : 4;

  const recipient = (
    <p className={styles.recipientLine}>
      Gửi tới <b>{order.customer_name}</b> · <b>{order.customer_contact}</b>
    </p>
  );

  return (
    <StorefrontShell section="lookup">
      <div className={`${styles.viewport} ${styles.inShell}`}>
        <CheckoutFlowBar backHref="/" backLabel="Về trang chủ" />
        <section className={`${styles.layout} ${styles.layoutStepFirst}`}>
          <OrderSheet
            adjustment={order.discount_amount > 0
              ? { label: `Voucher ${order.voucher_code ?? ""}`.trim(), value: `-${formatCurrency(order.discount_amount)}` }
              : null}
            artwork={{ name: order.product_name, category: null, image_url: null }}
            description={order.product_description}
            handling={getOrderStatusLabel(order.status)}
            name={order.product_name}
            orderCode={order.order_code}
            total={order.final_amount}
            warranty={order.warranty_policy_snapshot}
            terms={order.warranty_terms_snapshot}
            wasPrice={order.discount_amount > 0 ? order.list_price : null}
          />

          <div className={`${styles.paper} ${isDelivered ? styles.paperFit : ""}`}>
            <div className={`${styles.paperContent} ${isAwaitingPayment && order.payos_checkout_url ? "" : styles.paperCentered}`}>
              <CheckoutSteps complete={isDelivered} current={step} failed={isCancelled} />

              {isPayOS && order.payos_checkout_url && isAwaitingPayment ? (
                <div>
                  <h1 className={styles.title} style={{ fontFamily: SERIF }}>Quét mã thanh toán</h1>
                  <span aria-hidden="true" className={styles.flourish}><i /><b>✦</b><i /></span>
                  {query.cancelled ? (
                    <p className={styles.cancelledNotice}>
                      Giao dịch trước chưa hoàn tất. Bạn có thể quét lại mã QR nếu đơn vẫn đang chờ thanh toán.
                    </p>
                  ) : null}

                  <div className={styles.payBlock}>
                    {qrSrc ? (
                      <div className={styles.qrFrame}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img alt={`QR thanh toán ${order.order_code}`} className={styles.qrImage} src={qrSrc} />
                      </div>
                    ) : (
                      <div className={`${styles.qrFrame} ${styles.qrPending}`}>
                        <QrCode size={40} />
                        <span>Mã QR đang được tạo, thử lại sau ít giây.</span>
                      </div>
                    )}

                    <dl className={styles.payFacts}>
                      <div className={styles.payFact}>
                        <dt>Số tiền</dt>
                        <dd className={styles.payAmount}>{formatCurrency(order.final_amount)}</dd>
                      </div>
                      <div className={styles.payFact}>
                        <dt>Nội dung</dt>
                        <dd className={styles.payCopy}><code>{order.payment_content}</code><CopyButton label="Chép" value={order.payment_content} /></dd>
                      </div>
                    </dl>
                  </div>

                  <p className={styles.fieldHelp}>Không sửa số tiền hoặc nội dung chuyển khoản mà ngân hàng tự điền từ mã QR.</p>
                  <PayOSPaymentWatcher accessToken={accessToken} appearance="paper" orderCode={order.order_code} />
                </div>
              ) : order.status === "CHO_THANH_TOAN" ? (
                <div className={styles.statusBlock}>
                  <QrCode className={styles.statusIcon} size={40} />
                  <h1 className={styles.title} style={{ fontFamily: SERIF }}>Chưa có mã thanh toán</h1>
                  <p className={styles.subtitle}>Đơn đã được tạo. Tạo lại mã QR để tiếp tục thanh toán.</p>
                  <div className={styles.statusAction}>
                    <PayOSCreatePaymentButton accessToken={accessToken} appearance="paper" orderCode={order.order_code} />
                  </div>
                </div>
              ) : order.status === "DA_HUY" ? (
                <div>
                  <div className={styles.statusBlock}>
                    <TriangleAlert className={`${styles.statusIcon} ${styles.statusDanger}`} size={40} />
                    <h1 className={styles.title} style={{ fontFamily: SERIF }}>Đơn hàng đã hủy</h1>
                    <p className={styles.subtitle}>
                      Đơn hàng này đã hết hạn thanh toán hoặc đã bị hủy. Vui lòng không chuyển khoản thêm lần nữa. Nếu bạn đã chuyển khoản, hãy liên hệ admin kèm mã đơn để được kiểm tra và hỗ trợ.
                    </p>
                  </div>
                  <div className={styles.statusAction}>
                    <Link className={styles.secondaryLink} href="/products">Xem các gói khác</Link>
                  </div>
                </div>
              ) : isDelivered ? (
                <div className={styles.deliveredSheet}>
                  <div className={styles.statusBlock}>
                    <span className={styles.seal}><Check size={26} /></span>
                    <h1 className={styles.title} style={{ fontFamily: SERIF }}>Đã giao hàng</h1>
                    {recipient}
                  </div>

                  {deliveryContent ? (
                    <div className={styles.deliveryBox}>
                      <div className={styles.deliveryHead}>
                        <p className={styles.noteTitle}>Nội dung tài khoản</p>
                        <CopyButton label="Sao chép" value={deliveryContent} />
                      </div>
                      <pre className={styles.deliveryContent}>{deliveryContent}</pre>
                    </div>
                  ) : null}

                  <p className={styles.thanksNote}>
                    Cảm ơn bạn đã mua hàng! Nếu có sự cố về tài khoản, hãy liên hệ admin để được hỗ trợ bảo hành.
                  </p>

                  <Link className={`${styles.primaryButton} ${styles.statusAction}`} href="/products">Mua thêm gói khác</Link>
                </div>
              ) : (
                <div>
                  <OrderAutoRefresh />
                  <div className={styles.statusBlock}>
                    <span className={`${styles.seal} ${styles.sealPending}`}><Hourglass size={24} /></span>
                    <h1 className={styles.title} style={{ fontFamily: SERIF }}>Đã nhận thanh toán</h1>
                    <p className={styles.statusPill}><span aria-hidden="true" className={styles.statusDot} />{getOrderStatusLabel(order.status)}</p>
                    <p className={styles.subtitle}>Shop đang chuẩn bị và sẽ giao hàng ngay tại trang này, bạn không cần tải lại.</p>
                    {recipient}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
        <CheckoutHelpLine zaloHref={zaloHref} />
      </div>
    </StorefrontShell>
  );
}
