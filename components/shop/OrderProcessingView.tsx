"use client";

import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Home,
  MessageCircle,
  QrCode,
  RefreshCw,
  Shield,
  Smartphone,
  Star,
  TriangleAlert,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FigmaBrand,
  FigmaChrome,
  MONO,
  SERIF,
} from "@/components/shop/FigmaChrome";
import { PayOSCreatePaymentButton } from "@/components/shop/PayOSCreatePaymentButton";
import { PaymentCountdown } from "@/components/shop/PaymentCountdown";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { MerchantSealLoader } from "@/components/loading/MerchantSealLoader";
import { parseDeliveryContent, type DeliveryFields } from "@/lib/delivery-content";
import { cn, formatCurrency, getOrderStatusLabel } from "@/lib/utils";
import type { OrderStatus, PaymentSettings, PublicOrder } from "@/types";

type Stage = {
  id: number;
  label: string;
  sub: string;
  duration: number;
};

const DELIVERY_STAGES: Stage[] = [
  {
    id: 0,
    label: "Xác nhận giao dịch",
    sub: "Quét QR và chuyển khoản đúng nội dung mã đơn.",
    duration: 1050,
  },
  {
    id: 1,
    label: "Kết nối kho hàng",
    sub: "Thanh toán đã khớp, hệ thống kết nối nguồn hàng.",
    duration: 1350,
  },
  {
    id: 2,
    label: "Khởi tạo tài khoản",
    sub: "Đang chuẩn bị tài nguyên và dữ liệu giao hàng.",
    duration: 1250,
  },
  {
    id: 3,
    label: "Hoàn tất đơn hàng",
    sub: "Tài khoản đã sẵn sàng giao cho khách.",
    duration: 0,
  },
];

const LIVE_STAGES: Record<OrderStatus, number> = {
  CHO_THANH_TOAN: 0,
  DA_THANH_TOAN: 1,
  DANG_XU_LY: 1,
  DANG_GOI_API: 2,
  DA_GIAO_HANG: 3,
  LOI_API: 2,
  CHO_XU_LY_THU_CONG: 2,
  DA_HUY: 0,
  DA_HOAN_TIEN: 0,
};

function getDeliveryContent(order: PublicOrder) {
  const content = order.delivery_data?.content;
  return typeof content === "string" ? content : "";
}

function hasPaymentConfig(settings: PaymentSettings) {
  return (
    settings.payment_bank_code &&
    settings.payment_account_number &&
    settings.payment_account_number !== "Chưa cấu hình" &&
    settings.payment_account_name &&
    settings.payment_account_name !== "Chưa cấu hình"
  );
}

function getQrUrl(order: PublicOrder, settings: PaymentSettings) {
  if (!hasPaymentConfig(settings)) {
    return "";
  }

  return `https://img.vietqr.io/image/${encodeURIComponent(
    settings.payment_bank_code,
  )}-${encodeURIComponent(
    settings.payment_account_number,
  )}-compact2.png?amount=${encodeURIComponent(
    String(order.sell_price),
  )}&addInfo=${encodeURIComponent(
    order.payment_content,
  )}&accountName=${encodeURIComponent(settings.payment_account_name)}`;
}

function getPayOSQrUrl(qrCode: string | null) {
  if (!qrCode) {
    return "";
  }

  if (qrCode.startsWith("http") || qrCode.startsWith("data:image")) {
    return qrCode;
  }

  return `https://api.qrserver.com/v1/create-qr-code/?size=420x420&data=${encodeURIComponent(qrCode)}`;
}

function CopyMiniButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1300);
  }

  return (
    <button
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] transition hover:-translate-y-0.5",
        copied ? "bg-[#ff5c39]/25 text-[#ff5c39]" : "bg-[#f4ecdc]/15 text-[#f4ecdc]/70",
      )}
      onClick={copy}
      style={{ fontFamily: MONO }}
      type="button"
    >
      {copied ? <Check size={11} /> : <Copy size={11} />}
      {copied ? "Đã copy" : label}
    </button>
  );
}

function StagePanel({
  order,
  stage,
  complete,
  danger,
  allDone,
  liveState,
}: {
  order: PublicOrder;
  stage: number;
  complete: boolean[];
  danger: boolean;
  allDone: boolean;
  liveState: "connecting" | "connected" | "retrying";
}) {
  const currentStage = DELIVERY_STAGES[stage] ?? DELIVERY_STAGES[0];
  const paymentMatched = order.status === "DA_THANH_TOAN" || order.status === "DANG_XU_LY";
  const title = danger
    ? getOrderStatusLabel(order.status)
    : paymentMatched
      ? "Đã nhận thanh toán"
      : currentStage.label;
  const subtitle = danger
    ? "Shop sẽ kiểm tra lại đơn này. Không chuyển khoản thêm lần nữa."
    : paymentMatched
      ? "Đơn đã thanh toán đủ và đang xếp hàng xử lý. Không chuyển khoản lại."
      : currentStage.sub;

  return (
    <section className="relative flex h-full min-h-0 flex-col items-center justify-center overflow-hidden rounded-[34px] border border-[#f4ecdc]/12 bg-[#0d1424]/70 px-7 py-10 text-center shadow-[0_34px_120px_rgba(0,0,0,0.24)] sm:px-10">
      <div className="pointer-events-none absolute left-[10%] top-[10%] h-1.5 w-1.5 rounded-full bg-[#ff5c39]" />
      <div
        className={cn(
          "absolute right-6 top-6 inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em]",
          liveState === "connected"
            ? "border-emerald-300/20 bg-emerald-300/10 text-emerald-200"
            : "border-[#f4ecdc]/10 bg-[#f4ecdc]/[0.06] text-[#f4ecdc]/55",
        )}
        style={{ fontFamily: MONO }}
      >
        {liveState === "connected" ? <RefreshCw size={12} /> : <InlineLoader label="Đang kết nối cập nhật trực tiếp" size={12} />}
        {liveState === "connected" ? "Cập nhật trực tiếp" : "Đang kết nối"}
      </div>
      <div
        className="mb-12 max-w-full rounded-full bg-[#f4ecdc]/10 px-5 py-3 text-sm uppercase tracking-[0.16em] text-[#f4ecdc]/75"
        style={{ fontFamily: MONO }}
      >
        #{order.order_code} · {order.customer_name}
      </div>

      {danger ? (
        <div className="grid h-32 w-32 place-items-center rounded-full border border-amber-300/40 bg-amber-300/10 text-amber-200">
          <TriangleAlert size={46} />
        </div>
      ) : allDone ? (
        <div className="grid h-32 w-32 place-items-center rounded-full border-2 border-[#ff5c39] bg-[#ff5c39]/20 text-[#ff5c39]">
          <Check size={48} />
        </div>
      ) : (
        <MerchantSealLoader label={currentStage.label} size={128} />
      )}

      <div className="mt-12 min-h-[92px] max-w-xl">
        <div
          className={cn(
            "animate-[storeFadeUp_0.35s_ease-out] text-3xl font-normal leading-tight sm:text-4xl",
            "text-[#f4ecdc]",
          )}
          key={`${currentStage.label}-${allDone}`}
          style={{ fontFamily: SERIF }}
        >
          {title}
        </div>
        <div
          className={cn(
            "mt-4 max-w-xl text-sm font-medium uppercase leading-6 tracking-[0.1em]",
            "text-[#f4ecdc]/62",
          )}
          style={{ fontFamily: MONO }}
        >
          {subtitle}
        </div>
      </div>

      <div className="mt-8 flex items-center gap-3 sm:gap-4">
        {DELIVERY_STAGES.map((item, index) => {
          const isComplete = complete[index];
          const isActive = index === stage && !isComplete;

          return (
            <div className="flex items-center gap-3" key={item.id}>
              <div
                className={cn(
                  "grid h-9 w-9 place-items-center rounded-full border transition-all sm:h-10 sm:w-10",
                  isComplete ? "border-[#ff5c39] bg-[#ff5c39] text-[#0a0f1c]" : "border-[#f4ecdc]/18 text-[#f4ecdc]/20",
                  isActive ? "border-[#f4ecdc] text-[#f4ecdc]" : "",
                  danger && index === stage ? "border-amber-300 text-amber-200" : "",
                )}
              >
                {isComplete ? (
                  <Check size={17} />
                ) : isActive && !danger ? (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#f4ecdc]" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                )}
              </div>
              {index < DELIVERY_STAGES.length - 1 ? (
                <div className={cn("h-px w-8 transition-all sm:w-12", isComplete ? "bg-[#ff5c39]" : "bg-[#f4ecdc]/15")} />
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex items-center gap-[48px] sm:gap-[76px]">
        {DELIVERY_STAGES.map((item, index) => (
          <span
            className={cn(
              "w-9 text-center text-xs font-bold uppercase tracking-[0.1em] sm:w-10",
              complete[index] ? "text-[#ff5c39]" : index === stage ? "text-[#f4ecdc]" : "text-[#f4ecdc]/25",
            )}
            key={item.id}
            style={{ fontFamily: MONO }}
          >
            {index + 1}
          </span>
        ))}
      </div>
    </section>
  );
}

function PaymentSidePanel({
  order,
  settings,
}: {
  order: PublicOrder;
  settings: PaymentSettings;
}) {
  const payosQrUrl = getPayOSQrUrl(order.payos_qr_code);
  const isPayOS = order.payment_provider === "PAYOS" || Boolean(order.payos_checkout_url);

  if (isPayOS) {
    return (
      <aside className="flex h-full min-h-0 flex-col rounded-[34px] border border-[#f4ecdc]/12 bg-[#0d1424]/70 p-5 shadow-[0_34px_120px_rgba(0,0,0,0.20)] xl:p-7">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
              Bước 1 / thanh toán
            </div>
            <h2 className="mt-2 text-3xl font-normal leading-none text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
              Thanh toán QR
            </h2>
          </div>
          <PaymentCountdown createdAt={order.created_at} expiresAt={order.payment_expires_at} />
        </div>

        {order.payos_checkout_url ? (
          <div className="grid flex-1 gap-4">
            <div className="mx-auto w-full max-w-[min(420px,52vh)] overflow-hidden rounded-[30px] bg-white p-3 shadow-[0_24px_70px_rgba(0,0,0,0.28)]">
              {payosQrUrl ? (
                <div className="relative aspect-square overflow-hidden rounded-[22px] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    alt={`QR thanh toán ${order.order_code}`}
                    className="h-full w-full object-contain"
                    src={payosQrUrl}
                  />
                </div>
              ) : (
                <div className="grid aspect-square place-items-center rounded-[22px] bg-slate-50 p-6 text-center text-sm leading-6 text-slate-500">
                  <QrCode className="mx-auto mb-3 text-[#ff5c39]" size={42} />
                  Mã QR thanh toán đang được tạo. Vui lòng thử lại sau ít giây.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid flex-1 place-items-center text-center">
            <div className="max-w-sm">
              <QrCode className="mx-auto text-[#ff5c39]" size={46} />
              <h3 className="mt-4 text-2xl font-normal text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
                Chưa có mã thanh toán
              </h3>
              <p className="mt-3 text-sm leading-6 text-[#f4ecdc]/60">
                Đơn đã tạo nhưng chưa có mã QR. Bạn có thể tạo lại mã thanh toán.
              </p>
              <div className="mt-6">
                <PayOSCreatePaymentButton orderCode={order.order_code} />
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {[
            ["Mã đơn", order.order_code],
            ["Số tiền", formatCurrency(order.sell_price)],
            ["Nội dung", order.payment_content],
            ["Trạng thái", getOrderStatusLabel(order.status)],
          ].map(([label, value]) => (
            <div
              className="min-w-0 rounded-2xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/8 px-4 py-3"
              key={label}
            >
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#f4ecdc]/45" style={{ fontFamily: MONO }}>
                {label}
              </div>
              <div className="mt-1 truncate text-sm font-semibold text-[#f4ecdc]">
                {value}
              </div>
            </div>
          ))}
        </div>

        <p className="mt-4 rounded-2xl border border-[#ff5c39]/25 bg-[#ff5c39]/10 p-4 text-sm leading-6 text-[#f4ecdc]/75">
          Sau khi thanh toán thành công, hệ thống chỉ xác nhận khi nhận thông báo giao dịch hợp lệ.
        </p>
      </aside>
    );
  }

  const qrUrl = getQrUrl(order, settings);
  const canRenderQr = Boolean(qrUrl);
  const rows = [
    ["Số tiền", formatCurrency(order.sell_price), false],
    ["Ngân hàng", settings.payment_bank_name, false],
    ["Số tài khoản", settings.payment_account_number, true],
    ["Chủ tài khoản", settings.payment_account_name, false],
    ["Nội dung CK", order.payment_content, true],
  ] as const;

  return (
    <aside className="flex h-full min-h-0 flex-col rounded-[34px] border border-[#f4ecdc]/12 bg-[#0d1424]/70 p-5 shadow-[0_34px_120px_rgba(0,0,0,0.20)] xl:p-7">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <div className="text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
            Bước 1 / Thanh toán
          </div>
          <h2 className="mt-2 text-3xl font-normal leading-none text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
            Quét QR để thanh toán
          </h2>
        </div>
        <PaymentCountdown createdAt={order.created_at} expiresAt={order.payment_expires_at} />
      </div>

      <div className="mx-auto w-full max-w-[min(460px,56vh)] overflow-hidden rounded-[30px] bg-white p-3 shadow-[0_24px_70px_rgba(0,0,0,0.28)]">
        <div className="relative aspect-square overflow-hidden rounded-[22px] bg-white">
          {canRenderQr ? (
            <Image
              alt={`QR thanh toán ${order.order_code}`}
              className="object-contain"
              fill
              priority
              sizes="(min-width: 1280px) 460px, 80vw"
              src={qrUrl}
            />
          ) : (
            <div className="grid h-full place-items-center bg-slate-50 p-6 text-center text-sm leading-6 text-slate-500">
              Chưa đủ cấu hình ngân hàng để hiển thị QR.
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {rows.map(([label, value, canCopy]) => (
          <div
            className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/8 px-4 py-3"
            key={label}
          >
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#f4ecdc]/45" style={{ fontFamily: MONO }}>
                {label}
              </div>
              <div className="mt-1 truncate text-sm font-semibold text-[#f4ecdc]">
                {value}
              </div>
            </div>
            {canCopy ? <CopyMiniButton label="Sao" text={value} /> : null}
          </div>
        ))}
      </div>

      <p className="mt-4 rounded-2xl border border-[#ff5c39]/25 bg-[#ff5c39]/10 p-4 text-sm leading-6 text-[#f4ecdc]/75">
        Đơn hàng sẽ tự động cập nhật sau khi giao dịch được xác nhận.
      </p>

    </aside>
  );
}

function StatusSidePanel({ order, settings }: { order: PublicOrder; settings: PaymentSettings }) {
  const waitingForAdmin = order.status === "CHO_XU_LY_THU_CONG";
  const paymentReview = order.payment_review_required === true;
  const supportHref = settings.support_zalo_url || settings.support_zalo_qr_image;
  return (
    <aside className="rounded-[34px] border border-[#f4ecdc]/12 bg-[#0d1424]/70 p-6 shadow-[0_34px_120px_rgba(0,0,0,0.20)]">
      <div className="mb-5 text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
        Đơn đang xử lý
      </div>
      <h2 className="text-3xl font-normal leading-none text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
        {paymentReview ? "Thanh toán cần đối soát" : getOrderStatusLabel(order.status)}
      </h2>
      <p className="mt-4 text-base leading-7 text-[#f4ecdc]/72">
        {paymentReview
          ? "Shop đã ghi nhận giao dịch cần kiểm tra và đang xử lý hoàn lại khoản tiền bất thường. Đơn này sẽ không được giao thêm hàng."
          : waitingForAdmin
          ? "Thanh toán đã được xác nhận. Admin đang chuẩn bị tài khoản; thông tin nhận hàng sẽ tự hiện trên trang này khi giao xong."
          : "Đơn đang cần shop kiểm tra. Trang này sẽ tự cập nhật khi có thay đổi."}
      </p>
      <div className="mt-6 rounded-2xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/8 p-4">
        <div className="text-[10px] uppercase tracking-[0.18em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
          Mã đơn
        </div>
        <div className="mt-2 break-all text-lg font-bold text-[#f4ecdc]" style={{ fontFamily: MONO }}>
          {order.order_code}
        </div>
      </div>
      {waitingForAdmin || paymentReview ? (
        <div className="mt-5 rounded-2xl border border-amber-300/25 bg-amber-300/10 p-4">
          <p className="text-sm font-semibold leading-6 text-amber-100">
            {paymentReview ? "Nếu cần kiểm tra tiến độ hoàn tiền, hãy liên hệ admin và gửi kèm mã đơn ở trên." : "Cần nhận gấp? Liên hệ admin và gửi kèm mã đơn ở trên."}
          </p>
          {supportHref ? (
            <a
              className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-[#0068ff] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#1677ff]"
              href={supportHref}
              rel="noreferrer"
              target="_blank"
            >
              Liên hệ Zalo admin
            </a>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}

function ViotpWaitingSidePanel({ order }: { order: PublicOrder }) {
  const progress = order.fulfillment_progress;
  if (!progress) return null;

  return (
    <aside className="flex h-full min-h-0 flex-col rounded-[34px] border border-[#f4ecdc]/12 bg-[#0d1424]/70 p-6 shadow-[0_34px_120px_rgba(0,0,0,0.20)] xl:p-7">
      <div className="text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
        SIM Việt Nam / Đang chờ OTP
      </div>
      <h2 className="mt-3 text-3xl font-normal leading-tight text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
        Số điện thoại đã sẵn sàng
      </h2>
      <p className="mt-4 text-base leading-7 text-[#f4ecdc]/72">
        {progress.message}
      </p>

      <div className="my-8 flex flex-1 flex-col items-center justify-center rounded-[28px] border border-emerald-300/20 bg-emerald-300/[0.06] px-6 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-full border border-emerald-300/25 bg-emerald-300/10 text-emerald-200">
          <Smartphone size={28} />
        </div>
        <div className="mt-6 text-[10px] uppercase tracking-[0.2em] text-[#f4ecdc]/45" style={{ fontFamily: MONO }}>
          Số điện thoại Việt Nam
        </div>
        <div className="mt-2 text-4xl font-bold tracking-[0.04em] text-[#f4ecdc]" style={{ fontFamily: MONO }}>
          {progress.phone_number}
        </div>
        <div className="mt-5">
          <CopyMiniButton label="Sao chép số" text={progress.phone_number} />
        </div>
      </div>

      <div className="rounded-2xl border border-amber-300/20 bg-amber-300/10 p-4 text-sm leading-6 text-amber-50/90">
        Không mua hoặc thuê thêm số khác cho đơn này. Hệ thống đang kiểm tra OTP bằng đúng phiên đã cấp và sẽ tự hiện mã khi nhận được.
      </div>
    </aside>
  );
}

function StepDetailSidePanel({ order, stage }: { order: PublicOrder; stage: number }) {
  const step = DELIVERY_STAGES[stage] ?? DELIVERY_STAGES[1];
  const isApiStep = stage === 2;
  const isFinalStep = stage >= 3;
  const rows = isApiStep || isFinalStep
    ? [
        ["Sản phẩm", order.product_name],
        ["Trạng thái", isFinalStep ? "Sẵn sàng nhận hàng" : "Đang chuẩn bị"],
        ["Mã đơn", order.order_code],
      ]
    : [
        ["Mã đơn", order.order_code],
        ["Số tiền", formatCurrency(order.sell_price)],
        ["Nội dung CK", order.payment_content],
      ];

  return (
    <aside className="flex h-full min-h-0 flex-col rounded-[34px] border border-[#f4ecdc]/12 bg-[#0d1424]/70 p-6 shadow-[0_34px_120px_rgba(0,0,0,0.20)] xl:p-7">
      <div className="text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
        Bước {stage + 1} / {step.label}
      </div>
      <h2 className="mt-3 text-3xl font-normal leading-none text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
        {isFinalStep ? "Sản phẩm đã sẵn sàng" : isApiStep ? "Đang chuẩn bị sản phẩm" : "Đã xác nhận thanh toán"}
      </h2>
      <p className="mt-4 text-sm leading-6 text-[#f4ecdc]/62">
        {isFinalStep
          ? "Thông tin nhận hàng đang được hiển thị cho bạn."
          : isApiStep
          ? "Shop đang chuẩn bị nội dung sản phẩm cho đơn hàng của bạn."
          : "Giao dịch đã được xác nhận và đơn hàng đã chuyển sang bước chuẩn bị sản phẩm."}
      </p>

      <div className="my-8 grid flex-1 place-items-center rounded-[28px] border border-[#f4ecdc]/10 bg-[#f4ecdc]/[0.04]">
        <div className="flex flex-col items-center text-center">
          <MerchantSealLoader label={isFinalStep ? "Đang mở thông tin nhận hàng" : "Đang chuẩn bị sản phẩm"} size={84} />
          <div className="mt-6 text-[10px] uppercase tracking-[0.25em] text-[#ff5c39]" style={{ fontFamily: MONO }}>
            {isFinalStep ? "Đang mở thông tin nhận hàng" : "Đang chuẩn bị sản phẩm"}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {rows.map(([label, value]) => (
          <div
            className="rounded-2xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/8 px-4 py-3"
            key={label}
          >
            <div className="text-[10px] uppercase tracking-[0.14em] text-[#f4ecdc]/45" style={{ fontFamily: MONO }}>
              {label}
            </div>
            <div className="mt-1 truncate text-sm font-semibold text-[#f4ecdc]">
              {value}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

function SecretRow({
  label,
  value,
  startVisible,
}: {
  label: string;
  value: string;
  startVisible?: boolean;
}) {
  const [visible, setVisible] = useState(Boolean(startVisible));
  const masked = value.replace(/./g, "•");

  return (
    <div className="mb-4 rounded-xl border border-[#f4ecdc]/10 bg-[#f4ecdc]/[0.06] p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-[0.15em] text-[#f4ecdc]/45" style={{ fontFamily: MONO }}>
          {label}
        </span>
        <div className="flex items-center gap-2">
          <button
            className="inline-flex items-center gap-1 rounded-lg bg-[#f4ecdc]/12 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#f4ecdc]/70 transition hover:bg-[#f4ecdc]/18"
            onClick={() => setVisible((current) => !current)}
            style={{ fontFamily: MONO }}
            type="button"
          >
            {visible ? <EyeOff size={11} /> : <Eye size={11} />}
            {visible ? "Ẩn" : "Hiện"}
          </button>
          <CopyMiniButton text={value} />
        </div>
      </div>
      <div
        className="break-all text-sm text-[#f4ecdc] transition-all"
        style={{
          fontFamily: MONO,
          letterSpacing: visible ? "0.02em" : "0.15em",
        }}
      >
        {visible ? value : masked}
      </div>
    </div>
  );
}

function DeliverySidePanel({
  fields,
  order,
  settings,
}: {
  fields: DeliveryFields;
  order: PublicOrder;
  settings: PaymentSettings;
}) {
  const isLinkDelivery = fields.links.length > 0;
  const hasCredentials = Boolean(
    fields.account || fields.password || fields.twoFactor || fields.txt,
  );
  const note = fields.note.trim();
  const zaloHref = settings.support_zalo_url || settings.support_zalo_qr_image;
  const zaloLabel = settings.support_zalo_name
    ? `Zalo ${settings.support_zalo_name}`
    : "Hỗ trợ Zalo";
  const linkActionLabel = order.product_name.toLowerCase().includes("gemini")
    ? "Mở link kích hoạt Gemini"
    : "Mở link nhận sản phẩm";

  return (
    <aside className="overflow-hidden rounded-[34px] border border-[#f4ecdc]/12 bg-[#111827] shadow-[0_34px_120px_rgba(0,0,0,0.24)]">
      <div className="relative overflow-hidden bg-[#1a3f36] px-7 py-6">
        <div className="absolute -right-8 -top-14 text-[150px] font-light italic leading-none text-[#f4ecdc]/10" style={{ fontFamily: SERIF }}>
          {order.product_name[0] ?? "R"}
        </div>
        <div className="relative">
          <div className="mb-2 text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
            Bước 4 / Nhận hàng
          </div>
          <h2 className="text-3xl font-normal leading-none tracking-[-0.02em]" style={{ fontFamily: SERIF }}>
            {order.product_name}
          </h2>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex items-center gap-1">
              {Array.from({ length: 5 }).map((_, index) => (
                <Star className="fill-[#ff5c39] text-[#ff5c39]" key={index} size={11} />
              ))}
            </div>
            <span className="text-[10px] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
              {formatCurrency(order.sell_price)}
            </span>
          </div>
        </div>
      </div>

      <div className="px-7 pb-7 pt-6">
        <div className="mb-4 text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/35" style={{ fontFamily: MONO }}>
          Thông tin nhận hàng
        </div>

        {isLinkDelivery ? (
          <div className="mb-4 space-y-3">
            {fields.links.map((link, index) => {
              const hostname = new URL(link).hostname.replace(/^www\./, "");
              return (
                <div className="rounded-2xl border border-[#40a9ff]/30 bg-[#0068ff]/12 p-4" key={link}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#75baff]" style={{ fontFamily: MONO }}>
                        Link kích hoạt{fields.links.length > 1 ? ` ${index + 1}` : ""}
                      </div>
                      <div className="mt-1 truncate text-sm text-[#f4ecdc]/62">{hostname}</div>
                    </div>
                    <CopyMiniButton label="Sao chép" text={link} />
                  </div>
                  <a
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0068ff] px-4 py-3.5 text-sm font-bold text-white transition hover:-translate-y-0.5 hover:bg-[#1677ff]"
                    href={link}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {linkActionLabel}
                    <ExternalLink size={15} />
                  </a>
                </div>
              );
            })}
          </div>
        ) : null}

        {fields.account ? (
          <SecretRow
            label={fields.account.includes("@") ? "Email đăng nhập" : "Tài khoản đăng nhập"}
            startVisible
            value={fields.account}
          />
        ) : null}
        {fields.password ? <SecretRow label="Mật khẩu" value={fields.password} /> : null}
        {fields.twoFactor ? <SecretRow label="Mã 2FA" value={fields.twoFactor} /> : null}
        {fields.txt ? <SecretRow label="TXT / Dữ liệu gốc" value={fields.txt} /> : null}

        {!isLinkDelivery && !hasCredentials && fields.raw ? (
          <div className="mb-4 rounded-xl border border-[#f4ecdc]/10 bg-[#f4ecdc]/[0.06] p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-[0.15em] text-[#f4ecdc]/45" style={{ fontFamily: MONO }}>
                Nội dung nhận hàng
              </span>
              <CopyMiniButton label="Sao chép" text={fields.raw} />
            </div>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-sm leading-6 text-[#f4ecdc]">{fields.raw}</pre>
          </div>
        ) : null}

        <div className="mb-4 flex items-start gap-3 rounded-xl border border-[#ff5c39]/25 bg-[#ff5c39]/12 px-4 py-3">
          <ArrowRight className="mt-0.5 shrink-0 text-[#ff5c39]" size={13} />
          <p className="text-sm leading-6 text-[#f4ecdc]/78">
            <strong className="text-[#ff5c39]">Hướng dẫn:</strong>{" "}
            {isLinkDelivery
              ? "bấm mở link, đăng nhập đúng tài khoản cần nâng cấp và làm theo hướng dẫn trên trang. Không chia sẻ link này cho người khác."
              : hasCredentials
                ? "đăng nhập đúng tài khoản được giao, không đổi thông tin nếu mô tả sản phẩm không cho phép."
                : "sao chép và sử dụng nội dung nhận hàng theo đúng mô tả sản phẩm."}
          </p>
        </div>

        {note ? (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-[#f4ecdc]/10 bg-[#f4ecdc]/[0.06] px-4 py-3">
            <Shield className="mt-0.5 shrink-0 text-[#f4ecdc]/50" size={13} />
            <p className="whitespace-pre-wrap text-sm italic leading-6 text-[#f4ecdc]/62" style={{ fontFamily: SERIF }}>
              {note}
            </p>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row">
          {zaloHref ? (
            <a
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0068ff] py-3.5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#1677ff]"
              href={zaloHref}
              rel="noreferrer"
              target="_blank"
            >
              <MessageCircle size={15} />
              {zaloLabel}
            </a>
          ) : (
            <span
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0068ff]/80 py-3.5 text-sm font-semibold text-white"
              title="Liên hệ Zalo theo mã QR của shop"
            >
              <MessageCircle size={15} />
              {zaloLabel}
            </span>
          )}
          <Link
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#ff5c39] py-3.5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#ff744f]"
            href="/"
          >
            Mua tiếp
            <ArrowRight size={15} />
          </Link>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-4 border-t border-[#f4ecdc]/8 pt-4">
          {[
            { icon: <Shield size={11} />, text: "Bảo hành theo đơn" },
            { icon: <RefreshCw size={11} />, text: "Đổi mới nếu lỗi" },
            { icon: <MessageCircle size={11} />, text: "Hỗ trợ nhanh" },
          ].map((item) => (
            <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-[#f4ecdc]/35" key={item.text} style={{ fontFamily: MONO }}>
              {item.icon}
              {item.text}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

function SidePanel({
  fields,
  order,
  paymentSettings,
  allDone,
  stage,
  danger,
}: {
  fields: DeliveryFields;
  order: PublicOrder;
  paymentSettings: PaymentSettings;
  allDone: boolean;
  stage: number;
  danger: boolean;
}) {
  if (allDone && order.status === "DA_GIAO_HANG") {
    return <DeliverySidePanel fields={fields} order={order} settings={paymentSettings} />;
  }

  if (order.fulfillment_progress?.type === "VIOTP_WAITING") {
    return <ViotpWaitingSidePanel order={order} />;
  }

  if (!danger && stage === 0) {
    return <PaymentSidePanel order={order} settings={paymentSettings} />;
  }

  if (!danger) {
    return <StepDetailSidePanel order={order} stage={stage} />;
  }

  return <StatusSidePanel order={order} settings={paymentSettings} />;
}

export function OrderProcessingView({
  accessToken,
  order: initialOrder,
  paymentSettings,
}: {
  accessToken?: string | null;
  order: PublicOrder;
  paymentSettings: PaymentSettings;
}) {
  const [order, setOrder] = useState(initialOrder);
  const [liveState, setLiveState] = useState<"connecting" | "connected" | "retrying">("connecting");
  const delivered = order.status === "DA_GIAO_HANG";
  const initiallyDelivered = useRef(initialOrder.status === "DA_GIAO_HANG");
  const danger = order.status === "LOI_API" || order.status === "CHO_XU_LY_THU_CONG" || order.status === "DA_HUY";
  const fields = useMemo(() => parseDeliveryContent(getDeliveryContent(order)), [order]);
  const initialStage = delivered ? DELIVERY_STAGES.length - 1 : LIVE_STAGES[order.status];
  const [stage, setStage] = useState(initialStage);
  const [complete, setComplete] = useState<boolean[]>(
    DELIVERY_STAGES.map((_, index) => delivered || index < initialStage),
  );
  const [allDone, setAllDone] = useState(delivered);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const streamUrl = new URL(
      `/api/orders/${encodeURIComponent(initialOrder.order_code)}/stream`,
      window.location.origin,
    );
    if (accessToken) streamUrl.searchParams.set("access", accessToken);
    const source = new EventSource(streamUrl.toString());

    source.onopen = () => setLiveState("connected");
    source.onmessage = (event) => {
      try {
        const nextOrder = JSON.parse(event.data) as PublicOrder;
        if (nextOrder.order_code !== initialOrder.order_code) return;
        if (nextOrder.status !== "DA_GIAO_HANG") {
          const nextStage = LIVE_STAGES[nextOrder.status];
          setStage(nextStage);
          setComplete(DELIVERY_STAGES.map((_, index) => index < nextStage));
          setAllDone(false);
        }
        setOrder((current) => current.updated_at === nextOrder.updated_at ? current : nextOrder);
        setLiveState("connected");
      } catch {
        setLiveState("retrying");
      }
    };
    source.onerror = () => setLiveState("retrying");

    return () => source.close();
  }, [accessToken, initialOrder.order_code]);

  useEffect(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];

    if (!delivered) return;
    if (initiallyDelivered.current) {
      setStage(DELIVERY_STAGES.length - 1);
      setComplete(DELIVERY_STAGES.map(() => true));
      setAllDone(true);
      return;
    }

    let elapsed = 0;
    DELIVERY_STAGES.forEach((item, index) => {
      timers.current.push(window.setTimeout(() => setStage(index), elapsed));

      if (index < DELIVERY_STAGES.length - 1) {
        elapsed += item.duration;
        timers.current.push(
          window.setTimeout(() => {
            setComplete((current) => {
              const next = [...current];
              next[index] = true;
              return next;
            });
          }, Math.max(0, elapsed - 240)),
        );
      } else {
        timers.current.push(
          window.setTimeout(() => {
            setComplete([true, true, true, true]);
            window.setTimeout(() => setAllDone(true), 620);
          }, elapsed + 450),
        );
      }
    });

    return () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current = [];
    };
  }, [delivered, order.status]);

  return (
    <FigmaChrome locked>
      <main className="relative h-full overflow-hidden px-5 pb-5 pt-20 sm:px-8 lg:px-10 xl:px-12">
        <FigmaBrand className="absolute left-1/2 top-7 hidden -translate-x-1/2 sm:block" />
        <div className="mx-auto grid h-[calc(100%-3.1rem)] max-w-[1580px] gap-6 lg:grid-cols-[minmax(460px,0.86fr)_minmax(560px,1.14fr)] xl:grid-cols-[minmax(540px,0.82fr)_minmax(720px,1.18fr)]">
          <StagePanel
            allDone={allDone}
            complete={complete}
            danger={danger}
            liveState={liveState}
            order={order}
            stage={stage}
          />
          <SidePanel
            allDone={allDone}
            danger={danger}
            fields={fields}
            order={order}
            paymentSettings={paymentSettings}
            stage={stage}
          />
        </div>
        <Link
          className="absolute bottom-4 left-1/2 flex w-fit -translate-x-1/2 items-center gap-2 text-sm font-semibold text-[#f4ecdc]/45 transition hover:text-[#f4ecdc]"
          href="/"
        >
          <Home size={15} />
          Về trang chủ
        </Link>
        <Link
          className="absolute bottom-4 right-5 flex items-center gap-2 text-sm font-semibold text-[#f4ecdc]/45 transition hover:text-[#f4ecdc] sm:right-8"
          href={`/order/${encodeURIComponent(order.order_code)}/support${accessToken ? `?access=${encodeURIComponent(accessToken)}` : ""}`}
        >
          <MessageCircle size={15} />
          Hỗ trợ &amp; Bảo hành
        </Link>
      </main>
    </FigmaChrome>
  );
}
