import { Activity } from "lucide-react";
import { PeriodFilter, TrackingTabs, type TrackingTab } from "@/components/admin/activity/TrackingShared";
import {
  getActivityEvents, getAdminTrackingOverview, getAuditDetail, getAuditEventTypes, getAuditLogs,
  getSessionDetail, getSessionTimeline, getTrackedProductOptions, getVisitorSessions,
  parseActivityFilters, parseAuditFilters, parseSessionFilters, resolveTrackingRange,
} from "@/lib/tracking/admin-analytics";
import { getTrackingSchemaState } from "@/lib/tracking/schema";
import { withDatabaseReadRetry } from "@/lib/database";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) { return Array.isArray(value) ? value[0] : value; }
function readWithRetry<T>(read: () => Promise<T>) { return withDatabaseReadRetry(() => read()); }

export default async function AdminActivityPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdminPagePermission("audit.read");
  const params = await searchParams;
  const requestedTab = first(params.tab);
  const tab: TrackingTab = requestedTab === "audit" || requestedTab === "events" || requestedTab === "sessions" ? requestedTab : "overview";
  const range = resolveTrackingRange(params);
  const schema = await getTrackingSchemaState();
  const urlParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { const item = first(value); if (item) urlParams.set(key, item); });
  if (!urlParams.has("tab")) urlParams.set("tab", tab);
  if (!urlParams.has("period")) urlParams.set("period", range.period);

  let content: React.ReactNode;
  if (!schema.tracking || !schema.auditContext) {
    content = (
      <section className="rounded-lg border border-amber-300 bg-amber-50 p-6 text-amber-950 shadow-soft">
        <h2 className="text-lg font-bold">Database chưa có Tracking Core</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6">Ứng dụng vẫn đăng nhập và vận hành bằng schema cũ, nhưng module này cần áp dụng migration <code className="rounded bg-white px-1.5 py-0.5">028_audit_activity_tracking.sql</code> và <code className="rounded bg-white px-1.5 py-0.5">029_audit_activity_query_indexes.sql</code> bằng tài khoản database owner.</p>
      </section>
    );
  } else if (tab === "overview") {
    const { TrackingOverview } = await import("@/components/admin/activity/TrackingOverview");
    content = <TrackingOverview data={await readWithRetry(() => getAdminTrackingOverview(range))} excludeBots={range.excludeBots !== false} />;
  } else if (tab === "audit") {
    const { AuditPanel } = await import("@/components/admin/activity/AuditPanel");
    const filters = parseAuditFilters(params, range);
    const [data, eventTypes, detail] = await readWithRetry(() => Promise.all([getAuditLogs(filters), getAuditEventTypes(), getAuditDetail(first(params.audit) ?? null)]));
    content = <AuditPanel data={data} detail={detail} eventTypes={eventTypes} filters={filters} params={urlParams} />;
  } else if (tab === "events") {
    const { ActivityPanel } = await import("@/components/admin/activity/ActivityPanel");
    const filters = parseActivityFilters(params, range);
    const [data, products] = await readWithRetry(() => Promise.all([getActivityEvents(filters), getTrackedProductOptions()]));
    content = <ActivityPanel data={data} filters={filters} params={urlParams} products={products} />;
  } else {
    const { SessionsPanel } = await import("@/components/admin/activity/SessionsPanel");
    const filters = parseSessionFilters(params, range);
    const sessionId = first(params.session) ?? null;
    const [data, detail, timeline] = await readWithRetry(() => Promise.all([getVisitorSessions(filters), getSessionDetail(sessionId), getSessionTimeline(sessionId)]));
    content = <SessionsPanel data={data} detail={detail} filters={filters} params={urlParams} timeline={timeline} />;
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div><p className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-700"><Activity size={15} /> Quản trị hệ thống</p><h1 className="mt-1 text-3xl font-bold text-slate-950">Nhật ký & Theo dõi</h1><p className="mt-1 text-sm text-slate-500">Theo dõi truy cập, hành vi khách hàng và lịch sử thay đổi hệ thống.</p></div>
        {schema.tracking ? <PeriodFilter range={range} showBots={tab !== "audit"} tab={tab} /> : null}
      </header>
      <TrackingTabs active={tab} params={urlParams} />
      {content}
    </div>
  );
}
