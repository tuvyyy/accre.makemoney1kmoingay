import {
  AlertTriangle, ArrowRight, Check, CircleDashed, Clock3, CreditCard,
  LockKeyhole, PackageSearch, ReceiptText, Send, ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import type { AdminOrderTimelineState, AdminOrderTimelineStep } from "@/lib/admin-order-timeline";
import { cn, formatDateTime } from "@/lib/utils";

const stepIcons = {
  CREATED: ReceiptText,
  HELD: LockKeyhole,
  PAID: CreditCard,
  SOURCED: PackageSearch,
  DELIVERED: Send,
  AFTER_SALES: ShieldCheck,
};

const stateStyles: Record<AdminOrderTimelineState, {
  card: string;
  connector: string;
  icon: string;
  label: string;
}> = {
  DONE: {
    card: "border-emerald-200 bg-emerald-50/50",
    connector: "bg-emerald-300",
    icon: "bg-emerald-600 text-white",
    label: "text-emerald-700",
  },
  ACTIVE: {
    card: "border-blue-300 bg-blue-50/60 ring-1 ring-blue-100",
    connector: "bg-blue-300",
    icon: "bg-blue-600 text-white ring-4 ring-blue-100",
    label: "text-blue-700",
  },
  ERROR: {
    card: "border-red-300 bg-red-50 ring-1 ring-red-100",
    connector: "bg-red-300",
    icon: "bg-red-600 text-white ring-4 ring-red-100",
    label: "text-red-700",
  },
  PENDING: {
    card: "border-slate-200 bg-white",
    connector: "bg-slate-200",
    icon: "bg-slate-200 text-slate-500",
    label: "text-slate-500",
  },
  SKIPPED: {
    card: "border-dashed border-slate-200 bg-slate-50/60",
    connector: "bg-slate-200",
    icon: "bg-slate-100 text-slate-400 ring-1 ring-slate-200",
    label: "text-slate-500",
  },
};

function StateIcon({ state }: { state: AdminOrderTimelineState }) {
  if (state === "DONE") return <Check size={15} strokeWidth={3} />;
  if (state === "ERROR") return <AlertTriangle size={15} />;
  if (state === "ACTIVE") return <Clock3 size={15} />;
  return <CircleDashed size={15} />;
}

export function AdminOrderTimeline({ steps }: { steps: AdminOrderTimelineStep[] }) {
  const errorCount = steps.filter((step) => step.state === "ERROR").length;
  const activeStep = steps.find((step) => step.state === "ACTIVE");

  return (
    <Card className="overflow-hidden p-0">
      <header className="flex flex-col gap-2 border-b border-slate-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Vòng đời đơn hàng</p>
          <h2 className="mt-1 text-lg font-bold text-ink">Timeline đơn hàng chuẩn</h2>
          <p className="mt-1 text-xs text-slate-500">Mỗi bước chỉ hiển thị kết quả nghiệp vụ; log kỹ thuật vẫn nằm trong phần tra cứu bên dưới.</p>
        </div>
        {errorCount ? (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700"><AlertTriangle size={14} />{errorCount} bước cần xử lý</span>
        ) : activeStep ? (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1.5 text-xs font-bold text-blue-700"><Clock3 size={14} />Đang ở bước {activeStep.title.toLocaleLowerCase("vi")}</span>
        ) : (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-700"><Check size={14} />Không có bước lỗi</span>
        )}
      </header>

      <ol className="grid gap-0 p-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6" aria-label="Tạo đơn, giữ kho, thanh toán, lấy hàng, giao khách, bảo hành hoặc hoàn tiền">
        {steps.map((step, index) => {
          const Icon = stepIcons[step.key];
          const styles = stateStyles[step.state];
          return (
            <li className="relative min-w-0 p-1.5" key={step.key}>
              {index < steps.length - 1 ? (
                <>
                  <span className={cn("absolute bottom-[-7px] left-[29px] top-[50px] w-0.5 md:hidden", styles.connector)} />
                  <ArrowRight aria-hidden="true" className="absolute -right-2 top-7 z-20 hidden text-slate-300 2xl:block" size={16} />
                </>
              ) : null}
              <article className={cn("relative z-10 h-full rounded-lg border p-3.5", styles.card)}>
                <div className="flex items-start gap-3">
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", styles.icon)}><StateIcon state={step.state} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Bước {index + 1}</span>
                      <Icon className="ml-auto shrink-0 text-slate-400" size={15} />
                    </div>
                    <h3 className="mt-0.5 text-sm font-bold text-ink">{step.title}</h3>
                    <p className={cn("mt-1 text-xs font-bold", styles.label)}>{step.statusText}</p>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-5 text-slate-600">{step.description}</p>
                <p className="mt-2 text-[11px] text-slate-400">{step.time ? formatDateTime(step.time) : step.state === "SKIPPED" ? "Không có mốc thời gian" : "Đang chờ"}</p>

                {step.state === "ERROR" && step.guidance ? (
                  <div className="mt-3 rounded-md border border-red-200 bg-white/80 p-2.5 text-xs leading-5 text-red-900">
                    <strong className="block">Hướng xử lý</strong>
                    <span>{step.guidance}</span>
                  </div>
                ) : null}
                {step.action ? (
                  <Link className={cn(
                    "mt-3 inline-flex items-center gap-1.5 text-xs font-bold underline decoration-1 underline-offset-4",
                    step.state === "ERROR" ? "text-red-700" : "text-blue-700",
                  )} href={step.action.href}>{step.action.label}<ArrowRight size={13} /></Link>
                ) : null}
              </article>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

