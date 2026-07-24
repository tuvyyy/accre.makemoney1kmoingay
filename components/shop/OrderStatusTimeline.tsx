import { AlertTriangle, CheckCircle2, Circle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { OrderStatus } from "@/types";

const steps: Array<{ status: OrderStatus; label: string }> = [
  { status: "CHO_THANH_TOAN", label: "Chờ thanh toán" },
  { status: "DA_THANH_TOAN", label: "Đã thanh toán" },
  { status: "DANG_GOI_API", label: "Đang gọi API" },
  { status: "DA_GIAO_HANG", label: "Đã giao hàng" },
];

const specialStatuses: Partial<Record<OrderStatus, string>> = {
  LOI_API: "Lỗi giao hàng tự động",
  CHO_XU_LY_THU_CONG: "Đã thanh toán, chờ admin giao hàng",
  DA_HUY: "Đã hủy",
  DA_HOAN_TIEN: "Đã hoàn tiền",
  DANG_XU_LY: "Đang xử lý",
};

export function OrderStatusTimeline({ current }: { current: OrderStatus }) {
  const currentIndex = steps.findIndex((step) => step.status === current);
  const specialLabel = specialStatuses[current];

  return (
    <div className="grid gap-3">
      {steps.map((step, index) => {
        const isCurrent = step.status === current;
        const isDone = currentIndex >= 0 && index <= currentIndex;
        const Icon = isDone ? CheckCircle2 : Circle;

        return (
          <div
            className="flex items-center gap-3 rounded-md border border-slate-200 bg-white p-3"
            key={step.status}
          >
            <Icon className={isDone ? "text-mint" : "text-slate-300"} size={20} />
            <span className="font-medium text-ink">{step.label}</span>
            {isCurrent ? <Badge tone="green">Hiện tại</Badge> : null}
          </div>
        );
      })}

      {specialLabel ? (
        <div className="flex items-center gap-3 rounded-md border border-amber-200 bg-amber-50 p-3">
          <AlertTriangle className="text-amber-600" size={20} />
          <span className="font-medium text-ink">{specialLabel}</span>
          <Badge tone={current === "LOI_API" ? "red" : "amber"}>Hiện tại</Badge>
        </div>
      ) : null}
    </div>
  );
}
