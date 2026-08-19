import Image from "next/image";
import { CopyButton } from "@/components/shop/CopyButton";
import { PaymentCountdown } from "@/components/shop/PaymentCountdown";
import { formatCurrency } from "@/lib/utils";
import type { PaymentSettings, PublicOrder } from "@/types";

const MONO = "var(--font-store-mono)";
const SERIF = "var(--font-store-serif)";

function hasPaymentConfig(settings: PaymentSettings) {
  return (
    settings.payment_bank_code &&
    settings.payment_account_number &&
    settings.payment_account_number !== "Chưa cấu hình" &&
    settings.payment_account_name &&
    settings.payment_account_name !== "Chưa cấu hình"
  );
}

export function PaymentBox({
  order,
  settings,
}: {
  order: PublicOrder;
  settings: PaymentSettings;
}) {
  const canRenderQr = hasPaymentConfig(settings);
  const qrUrl = canRenderQr
    ? `https://img.vietqr.io/image/${encodeURIComponent(
        settings.payment_bank_code,
      )}-${encodeURIComponent(
        settings.payment_account_number,
      )}-compact2.png?amount=${encodeURIComponent(
        String(order.sell_price),
      )}&addInfo=${encodeURIComponent(
        order.payment_content,
      )}&accountName=${encodeURIComponent(settings.payment_account_name)}`
    : "";

  const rows = [
    ["Mã đơn", order.order_code, true],
    ["Sản phẩm", order.product_name, false],
    ["Số tiền", formatCurrency(order.sell_price), false],
    ["Ngân hàng", settings.payment_bank_name, false],
    ["Số tài khoản", settings.payment_account_number, true],
    ["Chủ tài khoản", settings.payment_account_name, false],
    ["Nội dung CK", order.payment_content, true],
  ] as const;

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div>
        <div className="mb-4 text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
          Quét mã để thanh toán
        </div>
        <div className="overflow-hidden rounded-3xl bg-white p-5 shadow-[0_24px_70px_rgba(0,0,0,0.28)]">
          {canRenderQr ? (
            <div className="relative aspect-square overflow-hidden rounded-2xl bg-white">
              <Image
                alt={`QR thanh toán ${order.order_code}`}
                className="object-contain"
                fill
                priority
                sizes="(min-width: 1024px) 360px, 100vw"
                src={qrUrl}
              />
            </div>
          ) : (
            <div className="grid aspect-square place-items-center rounded-2xl bg-slate-50 p-6 text-center text-sm leading-6 text-slate-500">
              Chưa đủ cấu hình ngân hàng để hiển thị QR.
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
            Thông tin chuyển khoản
          </div>
          <PaymentCountdown createdAt={order.created_at} expiresAt={order.payment_expires_at} />
        </div>

        <div className="space-y-3">
          {rows.map(([label, value, canCopy]) => {
            const isAmount = label === "Số tiền";
            const isContent = label === "Nội dung CK";

            return (
              <div
                className="flex flex-col gap-3 rounded-2xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/8 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                key={label}
              >
                <div>
                  <div className="text-[10px] uppercase tracking-[0.14em] text-[#f4ecdc]/45" style={{ fontFamily: MONO }}>
                    {label}
                    {isContent ? <span className="ml-2 text-[#ff5c39]">(quan trọng)</span> : null}
                  </div>
                  <div
                    className={isAmount ? "mt-1 text-2xl font-medium text-[#ff5c39]" : "mt-1 text-sm font-semibold text-[#f4ecdc]"}
                    style={{ fontFamily: isAmount ? SERIF : MONO }}
                  >
                    {value}
                  </div>
                </div>
                {canCopy ? (
                  <div className="shrink-0">
                    <CopyButton label="Sao chép" value={value} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <p className="mt-4 rounded-2xl border border-[#ff5c39]/25 bg-[#ff5c39]/10 p-4 text-sm leading-6 text-[#f4ecdc]/75">
          Chuyển khoản đúng số tiền và nội dung. Đơn hàng sẽ tự cập nhật sau khi giao dịch được xác nhận.
        </p>
      </div>
    </div>
  );
}
