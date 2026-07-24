"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Eye,
  Loader2,
  ReceiptText,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn, formatCurrency, formatDateTime, getOrderStatusLabel } from "@/lib/utils";
import type { OrderStatus, PublicOrder } from "@/types";

const steps = [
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

function cleanLabel(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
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

    const label = cleanLabel(line.slice(0, separatorIndex));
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
    return { activeIndex: 3, completedIndex: 3, tone: "green" as const };
  }

  if (status === "DA_THANH_TOAN" || status === "DANG_GOI_API" || status === "DANG_XU_LY") {
    return { activeIndex: 2, completedIndex: 1, tone: "blue" as const };
  }

  if (status === "LOI_API" || status === "CHO_XU_LY_THU_CONG") {
    return { activeIndex: 2, completedIndex: 1, tone: "amber" as const };
  }

  if (status === "DA_HUY" || status === "DA_HOAN_TIEN") {
    return { activeIndex: 1, completedIndex: 0, tone: "gray" as const };
  }

  return { activeIndex: 1, completedIndex: 0, tone: "blue" as const };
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

function badgeTone(status: OrderStatus) {
  if (status === "DA_GIAO_HANG") {
    return "green";
  }

  if (status === "LOI_API" || status === "DA_HUY") {
    return "red";
  }

  if (status === "CHO_THANH_TOAN" || status === "CHO_XU_LY_THU_CONG") {
    return "amber";
  }

  return "blue";
}

function FieldCopy({
  label,
  value,
  multiline = false,
  muted = false,
}: {
  label: string;
  value: string;
  multiline?: boolean;
  muted?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copyValue() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <label className="grid gap-2">
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      <div
        className={cn(
          "flex overflow-hidden rounded-md border bg-white shadow-sm transition focus-within:border-mint focus-within:ring-2 focus-within:ring-mint/20",
          muted ? "border-slate-200" : "border-slate-300",
        )}
      >
        {multiline ? (
          <textarea
            className="min-h-24 flex-1 resize-none bg-transparent px-3 py-3 text-sm font-semibold leading-6 text-ink outline-none"
            readOnly
            value={value}
          />
        ) : (
          <input
            className="h-12 min-w-0 flex-1 bg-transparent px-3 font-semibold text-ink outline-none"
            readOnly
            value={value}
          />
        )}
        <button
          className="grid w-12 shrink-0 place-items-center border-l border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-mint hover:text-white"
          onClick={copyValue}
          title={`Copy ${label}`}
          type="button"
        >
          {copied ? <Check size={17} /> : <Copy size={17} />}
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
  const [copiedAll, setCopiedAll] = useState(false);

  async function copyAll() {
    await navigator.clipboard.writeText(content);
    setCopiedAll(true);
    window.setTimeout(() => setCopiedAll(false), 1400);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 px-4 py-5 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-lg bg-white shadow-[0_28px_90px_rgba(24,32,47,0.28)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-mint">
              Tài khoản đã giao
            </p>
            <h2 className="mt-1 text-2xl font-bold text-ink">
              Thông tin nhận hàng
            </h2>
          </div>
          <button
            aria-label="Đóng"
            className="grid h-9 w-9 place-items-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-ink"
            onClick={onClose}
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid max-h-[72vh] gap-4 overflow-auto px-5 py-5">
          {fields.account ? (
            <FieldCopy label="Tài khoản / Email" value={fields.account} />
          ) : null}

          {fields.password ? (
            <FieldCopy label="Mật khẩu" value={fields.password} />
          ) : null}

          {fields.note ? (
            <FieldCopy label="Ghi chú" multiline muted value={fields.note} />
          ) : null}

          {!fields.account && !fields.password && !fields.note ? (
            <FieldCopy label="Nội dung nhận hàng" multiline value={fields.raw} />
          ) : null}

          <div className="flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row">
            <Button onClick={copyAll} type="button">
              {copiedAll ? <Check size={16} /> : <Copy size={16} />}
              {copiedAll ? "Đã copy toàn bộ" : "Copy toàn bộ"}
            </Button>
            <Button onClick={onClose} type="button" variant="secondary">
              Đóng
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OrderTicket({ order }: { order: PublicOrder }) {
  const deliveryContent = getDeliveryContent(order);
  const progress = useMemo(() => getProgress(order.status), [order.status]);
  const hasDelivery = order.status === "DA_GIAO_HANG" && Boolean(deliveryContent);
  const [isModalOpen, setIsModalOpen] = useState(() => hasDelivery);

  return (
    <>
      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_22px_70px_rgba(24,32,47,0.10)]">
        <div className="pointer-events-none absolute left-[-18px] top-1/2 h-9 w-9 -translate-y-1/2 rounded-full border border-slate-200 bg-[#f7f9fc]" />
        <div className="pointer-events-none absolute right-[-18px] top-1/2 h-9 w-9 -translate-y-1/2 rounded-full border border-slate-200 bg-[#f7f9fc]" />

        <div className="grid lg:grid-cols-[1fr_17rem]">
          <div className="p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-ink text-white">
                  <ReceiptText size={20} />
                </span>
                <div>
                  <p className="text-sm text-slate-500">Mã đơn</p>
                  <h2 className="mt-1 font-mono text-2xl font-bold tracking-wide text-ink">
                    {order.order_code}
                  </h2>
                </div>
              </div>
              <Badge tone={badgeTone(order.status)}>
                {getOrderStatusLabel(order.status)}
              </Badge>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Sản phẩm
                </p>
                <p className="mt-1 line-clamp-2 font-semibold text-ink">
                  {order.product_name}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Số tiền
                </p>
                <p className="mt-1 font-bold text-ink">
                  {formatCurrency(order.sell_price)}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Thời gian
                </p>
                <p className="mt-1 font-semibold text-ink">
                  {formatDateTime(order.created_at)}
                </p>
              </div>
            </div>

            <div className="mt-6">
              <div className="grid grid-cols-4 gap-2">
                {steps.map((step, index) => {
                  const isDone = index <= progress.completedIndex;
                  const isActive = index === progress.activeIndex;
                  const isError = isActive && progress.tone === "amber";
                  const Icon = isDone
                    ? CheckCircle2
                    : isError
                      ? AlertTriangle
                      : isActive
                        ? Loader2
                        : Circle;

                  return (
                    <div key={step.key}>
                      <div
                        className={cn(
                          "h-1.5 rounded-full",
                          isDone
                            ? "bg-mint"
                            : isActive
                              ? "bg-blue-500"
                              : "bg-slate-200",
                          isError && "bg-amber-400",
                        )}
                      />
                      <div className="mt-2 flex min-h-10 items-center gap-2 text-xs font-semibold text-slate-600">
                        <Icon
                          className={cn(
                            isActive && !isDone && "animate-spin",
                            isDone
                              ? "text-mint"
                              : isError
                                ? "text-amber-500"
                                : isActive
                                  ? "text-blue-500"
                                  : "text-slate-300",
                          )}
                          size={15}
                        />
                        <span className="leading-tight">{step.label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-5 rounded-md bg-slate-50 p-3 text-sm leading-6 text-slate-600">
              {statusMessage(order.status)}
            </p>
          </div>

          <aside className="border-t border-dashed border-slate-200 bg-slate-50/80 p-5 lg:border-l lg:border-t-0">
            <div className="grid h-full content-between gap-4">
              <div className="grid gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Khách hàng
                  </p>
                  <p className="mt-1 font-semibold text-ink">{order.customer_name}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Liên hệ
                  </p>
                  <p className="mt-1 break-all font-semibold text-ink">
                    {order.customer_contact}
                  </p>
                </div>
              </div>

              <div className="grid gap-2">
                {hasDelivery ? (
                  <Button onClick={() => setIsModalOpen(true)} type="button">
                    <Eye size={16} />
                    Xem tài khoản
                  </Button>
                ) : order.status === "CHO_THANH_TOAN" ? (
                  <Link
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white transition hover:bg-slate-700"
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

      {isModalOpen && hasDelivery ? (
        <AccountModal
          content={deliveryContent}
          onClose={() => setIsModalOpen(false)}
        />
      ) : null}
    </>
  );
}
