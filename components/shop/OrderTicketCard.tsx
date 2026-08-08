"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Eye,
  LockKeyhole,
  Mail,
  MessageSquareText,
  ReceiptText,
  TicketCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { cn, formatCurrency, formatDateTime, getOrderStatusLabel } from "@/lib/utils";
import type { OrderStatus, PublicOrder } from "@/types";

const timelineSteps = [
  { key: "created", label: "Tạo đơn" },
  { key: "paid", label: "Thanh toán" },
  { key: "fulfill", label: "Giao hàng" },
  { key: "done", label: "Nhận hàng" },
] as const;

type DeliveryFields = {
  account: string;
  password: string;
  note: string;
  raw: string;
};

function getDeliveryContent(order: PublicOrder) {
  const content = order.delivery_data?.content;
  return typeof content === "string" ? content : "";
}

function normalizeLabel(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .trim();
}

function parseDeliveryContent(content: string): DeliveryFields {
  const fields: DeliveryFields = {
    account: "",
    password: "",
    note: "",
    raw: content.trim(),
  };
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 1 && lines[0].includes("|")) {
    const [account, password, ...rest] = lines[0].split("|");
    fields.account = account?.trim() ?? "";
    fields.password = password?.trim() ?? "";
    fields.note = rest.join("|").trim();
    return fields;
  }

  for (const line of lines) {
    const separatorIndex = line.search(/[:：]/);

    if (separatorIndex === -1) {
      if (!fields.account && line.includes("|")) {
        const [account, password, ...rest] = line.split("|");
        fields.account = account?.trim() ?? "";
        fields.password = password?.trim() ?? "";
        fields.note = fields.note || rest.join("|").trim();
      } else {
        fields.note = fields.note ? `${fields.note}\n${line}` : line;
      }
      continue;
    }

    const label = normalizeLabel(line.slice(0, separatorIndex));
    const value = line.slice(separatorIndex + 1).trim();

    if (["tai khoan", "account", "email", "username", "user", "login"].some((key) => label.includes(key))) {
      fields.account = value;
      continue;
    }

    if (["mat khau", "password", "pass"].some((key) => label.includes(key))) {
      fields.password = value;
      continue;
    }

    if (["ghi chu", "note", "bao hanh", "huong dan"].some((key) => label.includes(key))) {
      fields.note = fields.note ? `${fields.note}\n${value}` : value;
      continue;
    }

    fields.note = fields.note ? `${fields.note}\n${line}` : line;
  }

  if (!fields.account && lines[0]?.includes("@")) {
    fields.account = lines[0];
  }

  return fields;
}

function getProgress(status: OrderStatus) {
  if (status === "DA_GIAO_HANG") {
    return { activeIndex: 3, completedIndex: 3, tone: "emerald" as const };
  }

  if (status === "DA_THANH_TOAN" || status === "DANG_GOI_API" || status === "DANG_XU_LY") {
    return { activeIndex: 2, completedIndex: 1, tone: "cyan" as const };
  }

  if (status === "LOI_API" || status === "CHO_XU_LY_THU_CONG") {
    return { activeIndex: 2, completedIndex: 1, tone: "amber" as const };
  }

  if (status === "DA_HUY" || status === "DA_HOAN_TIEN") {
    return { activeIndex: 1, completedIndex: 0, tone: "slate" as const };
  }

  return { activeIndex: 1, completedIndex: 0, tone: "cyan" as const };
}

function statusMessage(status: OrderStatus) {
  const messages: Record<OrderStatus, string> = {
    CHO_THANH_TOAN: "Đang chờ chuyển khoản đúng số tiền và đúng mã đơn.",
    DA_THANH_TOAN: "Đã nhận thanh toán, hệ thống chuẩn bị giao hàng.",
    DANG_XU_LY: "Đơn đang được xử lý.",
    DANG_GOI_API: "Đang chuẩn bị thông tin nhận hàng.",
    DA_GIAO_HANG: "Tài khoản đã được giao. Bấm xem tài khoản để mở chi tiết.",
    LOI_API: "Đã thanh toán nhưng giao hàng tự động lỗi.",
    CHO_XU_LY_THU_CONG: "Đã nhận thanh toán. Admin đang chuẩn bị tài khoản để giao qua hệ thống.",
    DA_HUY: "Đơn đã hủy.",
    DA_HOAN_TIEN: "Đơn đã hoàn tiền.",
  };

  return messages[status];
}

function statusStyle(status: OrderStatus) {
  if (status === "DA_GIAO_HANG") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }

  if (status === "LOI_API" || status === "DA_HUY") {
    return "border-red-200 bg-red-50 text-red-700";
  }

  if (status === "CHO_THANH_TOAN" || status === "CHO_XU_LY_THU_CONG") {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }

  return "border-cyan-200 bg-cyan-50 text-cyan-700";
}

function messageStyle(status: OrderStatus) {
  if (status === "DA_GIAO_HANG") {
    return "border-emerald-100 bg-emerald-50 text-emerald-900";
  }

  if (status === "LOI_API" || status === "CHO_XU_LY_THU_CONG") {
    return "border-amber-100 bg-amber-50 text-amber-900";
  }

  return "border-slate-200 bg-slate-50 text-slate-700";
}

function InfoBlock({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border p-4 transition-all duration-200 ease-out",
        highlight
          ? "border-emerald-100 bg-emerald-50/80"
          : "border-slate-100 bg-slate-50/80",
      )}
    >
      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p
        className={cn(
          "mt-2 line-clamp-2 font-semibold text-slate-950",
          highlight && "text-xl font-bold text-emerald-700",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function OrderProgressTimeline({ status }: { status: OrderStatus }) {
  const progress = getProgress(status);

  return (
    <div className="mt-7">
      <div className="grid grid-cols-4">
        {timelineSteps.map((step, index) => {
          const isDone = index <= progress.completedIndex;
          const isActive = index === progress.activeIndex;
          const isWarning = isActive && progress.tone === "amber";
          const Icon = isDone ? CheckCircle2 : isWarning ? AlertTriangle : Circle;

          return (
            <div className="relative flex flex-col items-center text-center" key={step.key}>
              {index < timelineSteps.length - 1 ? (
                <div
                  className={cn(
                    "absolute left-1/2 top-5 h-1 w-full rounded-full",
                    index < progress.completedIndex
                      ? "bg-gradient-to-r from-emerald-400 to-cyan-400"
                      : "bg-slate-200",
                  )}
                />
              ) : null}

              <span
                className={cn(
                  "relative z-10 grid h-10 w-10 place-items-center rounded-full border-4 border-white shadow-sm transition-all duration-200 ease-out",
                  isDone
                    ? "bg-emerald-500 text-white"
                    : isWarning
                      ? "bg-amber-400 text-white"
                      : isActive
                        ? "bg-cyan-500 text-white"
                        : "bg-slate-100 text-slate-400",
                )}
              >
                {isActive && !isDone && !isWarning ? (
                  <InlineLoader label="Đơn hàng đang xử lý" size={18} />
                ) : (
                  <Icon size={18} />
                )}
              </span>
              <span className="mt-2 max-w-20 text-xs font-bold leading-tight text-slate-700">
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FieldCopy({
  icon: Icon,
  label,
  value,
  multiline = false,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
  multiline?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copyValue() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <label className="grid gap-2">
      <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
        <Icon size={15} />
        {label}
      </span>
      <div className="flex overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-200 ease-out focus-within:border-emerald-200 focus-within:ring-4 focus-within:ring-emerald-100">
        {multiline ? (
          <textarea
            className="min-h-24 flex-1 resize-none bg-transparent px-4 py-3 text-sm font-semibold leading-6 text-slate-900 outline-none"
            readOnly
            value={value}
          />
        ) : (
          <input
            className="h-14 min-w-0 flex-1 bg-transparent px-4 text-base font-semibold text-slate-900 outline-none"
            readOnly
            value={value}
          />
        )}
        <button
          className="grid w-14 shrink-0 place-items-center border-l border-slate-200 bg-slate-50 text-slate-600 transition-all duration-200 ease-out hover:bg-emerald-500 hover:text-white"
          onClick={copyValue}
          title={`Copy ${label}`}
          type="button"
        >
          {copied ? <Check size={18} /> : <Copy size={18} />}
        </button>
      </div>
    </label>
  );
}

function AccountModal({
  content,
  onClose,
}: {
  content: string;
  onClose: () => void;
}) {
  const fields = useMemo(() => parseDeliveryContent(content), [content]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 px-4 py-5 backdrop-blur-md">
      <div className="w-full max-w-2xl overflow-hidden rounded-[28px] border border-white/80 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.30)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div>
            <p className="text-sm font-bold uppercase tracking-wide text-emerald-600">
              Tài khoản đã giao
            </p>
            <h2 className="mt-1 text-2xl font-bold text-slate-950">
              Thông tin nhận hàng
            </h2>
          </div>
          <button
            aria-label="Đóng"
            className="grid h-10 w-10 place-items-center rounded-full text-slate-500 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-slate-100 hover:text-slate-950"
            onClick={onClose}
            type="button"
          >
            <X size={19} />
          </button>
        </div>

        <div className="grid max-h-[72vh] gap-4 overflow-auto bg-gradient-to-b from-white to-slate-50 px-6 py-5">
          {fields.account ? (
            <FieldCopy icon={Mail} label="Tài khoản / Email" value={fields.account} />
          ) : null}

          {fields.password ? (
            <FieldCopy icon={LockKeyhole} label="Mật khẩu" value={fields.password} />
          ) : null}

          {fields.note ? (
            <FieldCopy icon={MessageSquareText} label="Ghi chú" multiline value={fields.note} />
          ) : null}

          {!fields.account && !fields.password && !fields.note ? (
            <FieldCopy icon={MessageSquareText} label="Nội dung nhận hàng" multiline value={fields.raw} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function OrderTicketCard({ order }: { order: PublicOrder }) {
  const deliveryContent = getDeliveryContent(order);
  const hasDelivery = order.status === "DA_GIAO_HANG" && Boolean(deliveryContent);
  const [isModalOpen, setIsModalOpen] = useState(() => hasDelivery);

  return (
    <>
      <article className="animate-[ticketFadeUp_420ms_ease-out]">
        <div className="relative overflow-hidden rounded-[28px] border border-white/80 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.12)] transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-[0_34px_100px_rgba(15,23,42,0.16)]">
          <div className="pointer-events-none absolute left-[-18px] top-1/2 hidden h-10 w-10 -translate-y-1/2 rounded-full border border-white/80 bg-gradient-to-br from-emerald-50 to-cyan-50 lg:block" />
          <div className="pointer-events-none absolute right-[16.25rem] top-[-18px] hidden h-10 w-10 rounded-full border border-white/80 bg-gradient-to-br from-emerald-50 to-cyan-50 lg:block" />
          <div className="pointer-events-none absolute right-[16.25rem] bottom-[-18px] hidden h-10 w-10 rounded-full border border-white/80 bg-gradient-to-br from-emerald-50 to-cyan-50 lg:block" />

          <div className="grid lg:grid-cols-[1fr_17rem]">
            <section className="p-5 sm:p-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-[0_14px_34px_rgba(16,185,129,0.28)]">
                    <ReceiptText size={22} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-500">Mã đơn</p>
                    <h2 className="mt-1 break-all font-mono text-2xl font-bold tracking-wide text-slate-950 sm:text-3xl">
                      {order.order_code}
                    </h2>
                  </div>
                </div>
                <span
                  className={cn(
                    "w-fit rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-wide",
                    statusStyle(order.status),
                  )}
                >
                  {getOrderStatusLabel(order.status)}
                </span>
              </div>

              <div className="mt-7 grid gap-3 md:grid-cols-3">
                <InfoBlock label="Sản phẩm" value={order.product_name} />
                <InfoBlock
                  highlight
                  label="Số tiền"
                  value={formatCurrency(order.sell_price)}
                />
                <InfoBlock label="Thời gian" value={formatDateTime(order.created_at)} />
              </div>

              <OrderProgressTimeline status={order.status} />

              <div
                className={cn(
                  "mt-7 rounded-2xl border px-4 py-3 text-sm font-medium leading-6",
                  messageStyle(order.status),
                )}
              >
                {statusMessage(order.status)}
              </div>
            </section>

            <aside className="relative border-t border-dashed border-slate-200 bg-gradient-to-b from-slate-50 to-white p-5 lg:border-l lg:border-t-0">
              <div className="pointer-events-none absolute left-1/2 top-[-18px] h-9 w-9 -translate-x-1/2 rounded-full border border-white/80 bg-gradient-to-br from-emerald-50 to-cyan-50 lg:hidden" />
              <div className="grid h-full content-between gap-6">
                <div className="grid gap-4">
                  <div className="flex items-center gap-2 text-emerald-700">
                    <TicketCheck size={18} />
                    <span className="text-xs font-bold uppercase tracking-wide">
                      Cuống vé
                    </span>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                      Khách hàng
                    </p>
                    <p className="mt-1 font-bold text-slate-950">
                      {order.customer_name}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                      Liên hệ
                    </p>
                    <p className="mt-1 break-all font-semibold text-slate-800">
                      {order.customer_contact}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-cyan-100 bg-cyan-50/70 p-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-cyan-700">
                      Mã vé
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-slate-950">
                      {order.order_code.slice(-8)}
                    </p>
                  </div>
                </div>

                <div className="grid gap-2">
                  {hasDelivery ? (
                    <Button
                      className="transition-all duration-200 ease-out hover:-translate-y-0.5"
                      onClick={() => setIsModalOpen(true)}
                      type="button"
                    >
                      <Eye size={16} />
                      Xem tài khoản
                    </Button>
                  ) : order.status === "CHO_THANH_TOAN" ? (
                    <Link
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-emerald-600"
                      href={`/order/${order.order_code}/payment`}
                    >
                      Thanh toán QR
                    </Link>
                  ) : (
                    <span className="rounded-md border border-slate-200 bg-white px-3 py-2 text-center text-sm font-semibold text-slate-500">
                      Chưa có tài khoản
                    </span>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </article>

      {isModalOpen && hasDelivery ? (
        <AccountModal
          content={deliveryContent}
          onClose={() => setIsModalOpen(false)}
        />
      ) : null}
    </>
  );
}
