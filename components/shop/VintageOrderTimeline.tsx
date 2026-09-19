import {
  Check,
  Clock,
  Minus,
  X,
} from "lucide-react";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { PublicOrder } from "@/types";

export type StepState = "DONE" | "ACTIVE" | "PENDING" | "ERROR" | "SKIPPED";

export type TimelineStep = {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  timestamp?: string | null;
  state: StepState;
};

export function buildOrderTimelineSteps(order: PublicOrder): TimelineStep[] {
  const isPaid =
    order.payment_status === "PAID" ||
    Boolean(order.paid_at) ||
    order.status === "CHO_XU_LY_THU_CONG" ||
    order.status === "DA_THANH_TOAN" ||
    order.status === "DANG_XU_LY" ||
    order.status === "DA_GIAO_HANG";

  const isCancelled = order.status === "DA_HUY";
  const isRefunded = order.status === "DA_HOAN_TIEN";
  const isDelivered = order.status === "DA_GIAO_HANG";
  const isManualWaiting = order.status === "CHO_XU_LY_THU_CONG";
  const isApiProcessing =
    order.status === "DANG_GOI_API" || order.status === "DANG_XU_LY";
  const isApiError = order.status === "LOI_API";

  // Bước 1: Khởi tạo đơn
  const step1: TimelineStep = {
    id: "created",
    stepNumber: 1,
    title: "Đặt hàng thành công",
    description: `Khởi tạo đơn hàng #${order.order_code}`,
    timestamp: order.created_at ? formatDateTime(order.created_at) : null,
    state: "DONE",
  };

  // Bước 2: Thanh toán
  let step2: TimelineStep;
  if (isPaid) {
    step2 = {
      id: "payment",
      stepNumber: 2,
      title: "Đã thanh toán",
      description: `Xác nhận thành công ${formatCurrency(order.paid_amount || order.sell_price)}`,
      timestamp: order.paid_at ? formatDateTime(order.paid_at) : null,
      state: "DONE",
    };
  } else if (isCancelled) {
    step2 = {
      id: "payment",
      stepNumber: 2,
      title: "Hết hạn thanh toán / Đã hủy",
      description: "Đơn bị hủy do chưa nhận được chuyển khoản",
      timestamp: order.updated_at ? formatDateTime(order.updated_at) : null,
      state: "ERROR",
    };
  } else if (isRefunded) {
    step2 = {
      id: "payment",
      stepNumber: 2,
      title: "Đã hoàn tiền",
      description: "Khoản thanh toán đã được hoàn trả lại cho khách",
      timestamp: order.updated_at ? formatDateTime(order.updated_at) : null,
      state: "ERROR",
    };
  } else {
    step2 = {
      id: "payment",
      stepNumber: 2,
      title: "Chờ thanh toán",
      description: "Vui lòng quét mã QR chuyển khoản đúng số tiền",
      state: "ACTIVE",
    };
  }

  // Bước 3: Xử lý đơn hàng
  let step3: TimelineStep;
  if (isDelivered) {
    step3 = {
      id: "processing",
      stepNumber: 3,
      title: "Đã chuẩn bị tài khoản",
      description: "Hệ thống đã chuẩn bị xong dữ liệu giao hàng",
      state: "DONE",
    };
  } else if (isManualWaiting) {
    step3 = {
      id: "processing",
      stepNumber: 3,
      title: "Chờ admin giao hàng",
      description: "Đơn đã thanh toán. Admin đang tiến hành cấp tài khoản",
      state: "ACTIVE",
    };
  } else if (isApiProcessing) {
    step3 = {
      id: "processing",
      stepNumber: 3,
      title: "Đang kết nối kho hàng",
      description: "Hệ thống đang tự động lấy tài nguyên từ kho",
      state: "ACTIVE",
    };
  } else if (isApiError) {
    step3 = {
      id: "processing",
      stepNumber: 3,
      title: "Chuyển sang xử lý thủ công",
      description: "Kho tự động tạm bận, admin sẽ hỗ trợ giao trực tiếp",
      state: "ACTIVE",
    };
  } else if (isCancelled || isRefunded) {
    step3 = {
      id: "processing",
      stepNumber: 3,
      title: "Xử lý đơn hàng",
      description: "Đã dừng xử lý do đơn bị hủy",
      state: "SKIPPED",
    };
  } else {
    step3 = {
      id: "processing",
      stepNumber: 3,
      title: "Chuẩn bị đơn hàng",
      description: "Bắt đầu xử lý ngay sau khi hoàn tất thanh toán",
      state: "PENDING",
    };
  }

  // Bước 4: Hoàn tất & Bàn giao
  let step4: TimelineStep;
  if (isDelivered) {
    step4 = {
      id: "delivered",
      stepNumber: 4,
      title: "Đã giao hàng thành công",
      description: "Thông tin tài khoản đã sẵn sàng để sử dụng",
      timestamp: order.delivered_at ? formatDateTime(order.delivered_at) : null,
      state: "DONE",
    };
  } else if (isCancelled || isRefunded) {
    step4 = {
      id: "delivered",
      stepNumber: 4,
      title: "Hoàn tất đơn hàng",
      description: "Đơn hàng đã kết thúc",
      state: "SKIPPED",
    };
  } else {
    step4 = {
      id: "delivered",
      stepNumber: 4,
      title: "Hoàn tất & Nhận hàng",
      description: "Xem và sao chép thông tin tài khoản trực tiếp tại đây",
      state: "PENDING",
    };
  }

  return [step1, step2, step3, step4];
}

export function VintageOrderTimeline({
  order,
  compact = false,
}: {
  order: PublicOrder;
  compact?: boolean;
}) {
  const steps = buildOrderTimelineSteps(order);

  if (compact) {
    return (
      <div className="grid grid-cols-4 gap-2">
        {steps.map((step) => {
          const isDone = step.state === "DONE";
          const isActive = step.state === "ACTIVE";
          const isError = step.state === "ERROR";

          return (
            <div
              className="flex flex-col items-center text-center"
              key={step.id}
            >
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition ${
                  isDone
                    ? "bg-[#2e6b4f] text-white"
                    : isActive
                      ? "bg-[#874b35] text-white ring-2 ring-[#874b35]/30"
                      : isError
                        ? "bg-[#8c4037] text-white"
                        : "border border-[#b99b6d]/40 bg-[#f7ede2] text-[#8c7760]"
                }`}
              >
                {isDone ? (
                  <Check size={12} strokeWidth={3} />
                ) : isError ? (
                  <X size={12} strokeWidth={3} />
                ) : (
                  step.stepNumber
                )}
              </div>
              <span
                className={`mt-1.5 text-[11px] font-semibold leading-tight ${
                  isActive
                    ? "text-[#874b35]"
                    : isDone
                      ? "text-[#1f4a36]"
                      : "text-[#725c49]"
                }`}
              >
                {step.title.replace(" thành công", "")}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-0">
      {steps.map((step, index) => {
        const isDone = step.state === "DONE";
        const isActive = step.state === "ACTIVE";
        const isError = step.state === "ERROR";
        const isSkipped = step.state === "SKIPPED";
        const isLast = index === steps.length - 1;

        return (
          <div className="relative flex items-start gap-3.5 pb-5 last:pb-0" key={step.id}>
            {/* Connector line */}
            {!isLast ? (
              <span
                className={`absolute left-[13px] top-[26px] bottom-0 w-[2px] ${
                  isDone ? "bg-[#2e6b4f]/70" : "border-l-2 border-dashed border-[#b99b6d]/40"
                }`}
              />
            ) : null}

            {/* Icon circle */}
            <div
              className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition shadow-sm ${
                isDone
                  ? "bg-[#2e6b4f] text-white"
                  : isActive
                    ? "bg-[#874b35] text-white ring-4 ring-[#874b35]/20 animate-[pulse_2.5s_infinite]"
                    : isError
                      ? "bg-[#8c4037] text-white ring-2 ring-[#8c4037]/25"
                      : isSkipped
                        ? "border border-[#c4b198] bg-[#e6dac6] text-[#8c7760]"
                        : "border border-[#b99b6d]/50 bg-[#f7ede2] text-[#8c7760]"
              }`}
            >
              {isDone ? (
                <Check size={14} strokeWidth={2.8} />
              ) : isActive ? (
                <Clock size={13} strokeWidth={2.4} />
              ) : isError ? (
                <X size={14} strokeWidth={2.6} />
              ) : isSkipped ? (
                <Minus size={13} strokeWidth={2.4} />
              ) : (
                <span className="text-[11px] font-mono">{step.stepNumber}</span>
              )}
            </div>

            {/* Step text content */}
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h4
                    className={`text-sm font-bold leading-tight ${
                      isActive
                        ? "text-[#874b35]"
                        : isDone
                          ? "text-[#1f4a36]"
                          : isError
                            ? "text-[#8c4037]"
                            : "text-[#5b4434]"
                    }`}
                  >
                    {step.title}
                  </h4>
                  {isActive ? (
                    <span className="rounded-full border border-[#874b35]/30 bg-[#874b35]/10 px-2 py-0.5 text-[10px] font-bold text-[#874b35]">
                      Hiện tại
                    </span>
                  ) : isDone ? (
                    <span className="rounded-full border border-[#2e6b4f]/30 bg-[#2e6b4f]/10 px-2 py-0.5 text-[10px] font-bold text-[#2e6b4f]">
                      Xong
                    </span>
                  ) : null}
                </div>

                {step.timestamp ? (
                  <time className="font-mono text-[11px] font-medium text-[#725c49]">
                    {step.timestamp}
                  </time>
                ) : null}
              </div>

              <p className="mt-1 text-xs leading-relaxed text-[#685340]">
                {step.description}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
