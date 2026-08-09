import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Paginated, TrackingRange } from "@/lib/tracking/admin-analytics";
export {
  actorTypeLabel,
  auditChangedFields,
  auditFieldLabel,
  deviceTypeLabel,
  entityTypeLabel,
  eventLabel,
  orderStatusLabel,
  outcomeLabel,
  referrerLabel,
} from "@/lib/tracking/presentation";

export type TrackingTab = "overview" | "audit" | "events" | "sessions";

const tabs: Array<{ key: TrackingTab; label: string }> = [
  { key: "overview", label: "Tổng quan" },
  { key: "audit", label: "Nhật ký hệ thống" },
  { key: "events", label: "Truy cập & hành vi" },
  { key: "sessions", label: "Phiên & thiết bị" },
];

export function compactId(value: string | null | undefined) {
  if (!value) return "-";
  return value.length <= 12 ? value : `${value.slice(0, 4).toUpperCase()}…${value.slice(-4).toUpperCase()}`;
}

export function formatAdminDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "-"
    : new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(date);
}

export function formatPercent(value: number) {
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value * 100)}%`;
}

function tabHref(params: URLSearchParams, tab: TrackingTab) {
  const next = new URLSearchParams();
  for (const key of ["period", "from", "to", "bots"]) {
    const value = params.get(key);
    if (value) next.set(key, value);
  }
  next.set("tab", tab);
  return `/admin/activity?${next.toString()}`;
}

export function TrackingTabs({ active, params }: { active: TrackingTab; params: URLSearchParams }) {
  return (
    <nav aria-label="Khu vực nhật ký" className="flex gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 shadow-soft">
      {tabs.map((tab) => (
        <Link
          aria-current={active === tab.key ? "page" : undefined}
          className={cn(
            "min-w-max rounded-md px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950",
            active === tab.key && "bg-slate-900 text-white hover:bg-slate-900 hover:text-white",
          )}
          href={tabHref(params, tab.key)}
          key={tab.key}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

export function PeriodFilter({ range, showBots = true, tab }: { range: TrackingRange; showBots?: boolean; tab: TrackingTab }) {
  return (
    <form className="flex flex-wrap items-end gap-2" method="get">
      <input name="tab" type="hidden" value={tab} />
      <label className="grid gap-1 text-xs font-semibold text-slate-600">
        Khoảng thời gian
        <select className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900" defaultValue={range.period} name="period">
          <option value="today">Hôm nay</option>
          <option value="7d">7 ngày</option>
          <option value="30d">30 ngày</option>
          <option value="custom">Tùy chọn</option>
        </select>
      </label>
      {range.period === "custom" ? (
        <>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">
            Từ ngày
            <input className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={range.fromInput} name="from" type="date" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600">
            Đến ngày
            <input className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm" defaultValue={range.toInput} name="to" type="date" />
          </label>
        </>
      ) : null}
      {showBots ? (
        <label className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700">
          <input defaultChecked={!range.excludeBots} name="bots" type="checkbox" value="include" />
          Bao gồm bot
        </label>
      ) : null}
      <button className="h-10 rounded-md bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800" type="submit">Áp dụng</button>
    </form>
  );
}

function pageHref(params: URLSearchParams, page: number) {
  const next = new URLSearchParams(params);
  next.set("page", String(page));
  return `/admin/activity?${next.toString()}`;
}

export function Pagination<T>({ data, params }: { data: Paginated<T>; params: URLSearchParams }) {
  if (data.total === 0) return null;
  const start = (data.page - 1) * data.pageSize + 1;
  const end = Math.min(data.page * data.pageSize, data.total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
      <span>Hiển thị {start}–{end} / {data.total}</span>
      <div className="flex items-center gap-2">
        <Link
          aria-disabled={data.page <= 1}
          className={cn("inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 font-semibold", data.page <= 1 && "pointer-events-none opacity-40")}
          href={pageHref(params, Math.max(1, data.page - 1))}
        >
          <ChevronLeft size={15} /> Trước
        </Link>
        <span className="min-w-20 text-center">{data.page} / {data.pages}</span>
        <Link
          aria-disabled={data.page >= data.pages}
          className={cn("inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 font-semibold", data.page >= data.pages && "pointer-events-none opacity-40")}
          href={pageHref(params, Math.min(data.pages, data.page + 1))}
        >
          Sau <ChevronRight size={15} />
        </Link>
      </div>
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="px-5 py-16 text-center text-sm text-slate-500">{children}</div>;
}
