import type { LucideIcon } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

export type AnalyticsTone = "amber" | "blue" | "emerald" | "violet";

export type RevenueSourceRow = {
  color: string;
  orderCount: number;
  providerCost: number;
  profit: number;
  providerName: string;
  revenue: number;
};

const TONE_CLASSES: Record<AnalyticsTone, { accent: string; icon: string; value: string }> = {
  amber: {
    accent: "bg-amber-500",
    icon: "bg-amber-50 text-amber-700",
    value: "text-amber-700",
  },
  blue: {
    accent: "bg-blue-500",
    icon: "bg-blue-50 text-blue-700",
    value: "text-blue-700",
  },
  emerald: {
    accent: "bg-emerald-500",
    icon: "bg-emerald-50 text-emerald-700",
    value: "text-emerald-700",
  },
  violet: {
    accent: "bg-violet-500",
    icon: "bg-violet-50 text-violet-700",
    value: "text-violet-700",
  },
};

export function AnalyticsMetricCard({
  icon: Icon,
  label,
  meta,
  note,
  tone,
  value,
}: {
  icon: LucideIcon;
  label: string;
  meta?: string;
  note: string;
  tone: AnalyticsTone;
  value: string;
}) {
  const classes = TONE_CLASSES[tone];

  return (
    <article className="relative min-h-36 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
      <span className={`absolute inset-y-0 left-0 w-1 ${classes.accent}`} />
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-md ${classes.icon}`}>
          <Icon size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-500">{label}</p>
            {meta ? <span className={`shrink-0 text-xs font-bold ${classes.value}`}>{meta}</span> : null}
          </div>
          <p className="mt-1 truncate text-2xl font-bold text-ink">{value}</p>
        </div>
      </div>
      <div className="mt-4 border-t border-slate-100 pt-3 text-xs font-medium text-slate-500">{note}</div>
    </article>
  );
}

export function RevenueBarChart({ rows }: { rows: RevenueSourceRow[] }) {
  const maxRevenue = Math.max(...rows.map((row) => row.revenue), 1);

  if (rows.length === 0) {
    return <div className="grid min-h-64 place-items-center px-6 text-sm text-slate-500">Chưa có đơn đã giao trong khoảng thời gian này.</div>;
  }

  return (
    <div className="grid min-h-72 gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_220px]">
      <div className="relative flex min-h-64 items-end gap-3 overflow-x-auto border-b border-l border-slate-200 px-4 pb-3 pt-8">
        <div className="pointer-events-none absolute inset-x-0 bottom-1/4 border-t border-dashed border-slate-200" />
        <div className="pointer-events-none absolute inset-x-0 bottom-2/4 border-t border-dashed border-slate-200" />
        <div className="pointer-events-none absolute inset-x-0 bottom-3/4 border-t border-dashed border-slate-200" />
        {rows.map((row, index) => (
          <div className="relative z-10 flex h-56 min-w-24 flex-1 flex-col items-center justify-end gap-2" key={row.providerName}>
            <span className="whitespace-nowrap text-xs font-bold text-ink">{formatCurrency(row.revenue)}</span>
            <div className="flex h-40 w-full max-w-20 items-end overflow-hidden rounded-t-md bg-slate-100">
              <span
                className="admin-revenue-bar block w-full rounded-t-md"
                key={`${row.providerName}-${row.revenue}`}
                style={{
                  animationDelay: `${120 + index * 90}ms`,
                  backgroundColor: row.color,
                  height: `${Math.max(6, Math.round((row.revenue / maxRevenue) * 100))}%`,
                }}
              />
            </div>
            <span className="max-w-28 truncate text-center text-xs font-semibold text-slate-600" title={row.providerName}>{row.providerName}</span>
          </div>
        ))}
      </div>
      <div className="divide-y divide-slate-100 self-center">
        {rows.map((row) => (
          <div className="py-3" key={row.providerName}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                <span className="truncate">{row.providerName}</span>
              </span>
              <span className="shrink-0 text-xs text-slate-500">{row.orderCount} đơn</span>
            </div>
            <p className="mt-1 pl-[18px] text-xs text-slate-500">Lãi {formatCurrency(row.profit)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RevenueDonut({ rows, total }: { rows: RevenueSourceRow[]; total: number }) {
  const { stops } = rows.reduce<{ cursor: number; stops: string[] }>((state, row) => {
    const next = state.cursor + (total > 0 ? (row.revenue / total) * 100 : 0);
    return {
      cursor: next,
      stops: [...state.stops, `${row.color} ${state.cursor}% ${next}%`],
    };
  }, { cursor: 0, stops: [] });
  const background = stops.length ? `conic-gradient(${stops.join(", ")})` : "conic-gradient(var(--admin-donut-empty, #cbd5e1) 0 100%)";

  return (
    <div className="grid items-center gap-6 p-5 sm:grid-cols-[170px_minmax(0,1fr)]">
      <div className="relative mx-auto h-40 w-40 rounded-full" style={{ background }}>
        <div className="absolute inset-8 grid place-items-center rounded-full bg-white text-center">
          <div>
            <p className="text-[11px] font-semibold uppercase text-slate-400">Doanh thu</p>
            <p className="mt-1 text-base font-bold text-ink">{formatCurrency(total)}</p>
          </div>
        </div>
      </div>
      <div className="divide-y divide-slate-100">
        {rows.map((row) => (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2.5 text-sm" key={row.providerName}>
            <span className="flex min-w-0 items-center gap-2 text-slate-600">
              <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
              <span className="truncate">{row.providerName}</span>
            </span>
            <span className="text-right">
              <strong className="block text-ink">{total ? Math.round((row.revenue / total) * 100) : 0}%</strong>
              <span className="text-[11px] text-slate-400">{formatCurrency(row.revenue)}</span>
            </span>
          </div>
        ))}
        {rows.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Chưa có dữ liệu.</p> : null}
      </div>
    </div>
  );
}
