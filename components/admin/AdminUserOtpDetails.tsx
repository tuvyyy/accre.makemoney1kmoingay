"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { csrfHeader } from "@/lib/client/csrf";
import { OtpAccountSelect } from "@/components/admin/OtpAccountSelect";
import { AdminPortalGrantDialog, type PortalGrantAction } from "@/components/admin/AdminPortalGrantDialog";
import {
  CalendarPlus,
  Check,
  Clock,
  Copy,
  KeyRound,
  MonitorSmartphone,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { grantIsUsable, portalDate, portalDateTimeInput, portalExpiryError, portalRenewalExpiry } from "@/lib/otp/portal-policy";
import { cn } from "@/lib/utils";
import type { AdminCustomer } from "@/types";
import type { PortalAccountOption, PortalEvent, PortalGrant } from "@/types/otp-portal";

type Data = { grants: PortalGrant[]; events: PortalEvent[]; hasMore: boolean };
const empty: Data = { grants: [], events: [], hasMore: false };

const eventLabels = {
  WEB_LOGIN: "Đăng nhập web",
  WEB_LOGOUT: "Đăng xuất web",
  OTP_REQUEST: "Yêu cầu OTP",
};

function presetExpiry(days: number) {
  return portalDateTimeInput(new Date(Date.now() + days * 86_400_000).toISOString());
}

function grantBadge(grant: PortalGrant, now: number) {
  if (grant.status === "REVOKED") {
    return { label: "Đã xóa gói", cls: "border-slate-200 bg-slate-100 text-slate-600" };
  }
  if (grant.account_status !== "ACTIVE") {
    return { label: "Acc tạm dừng", cls: "border-amber-200 bg-amber-50 text-amber-700" };
  }
  if (Date.parse(grant.assigned_at) > now) {
    return { label: "Chưa bắt đầu", cls: "border-blue-200 bg-blue-50 text-blue-700" };
  }
  if (grantIsUsable(grant, now)) {
    const remainingMs = Date.parse(grant.expires_at) - now;
    if (remainingMs <= 3 * 86_400_000) {
      return { label: "Còn hạn (sắp hết)", cls: "border-amber-200 bg-amber-50 text-amber-700" };
    }
    return { label: "Còn hạn", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  }
  return { label: "Hết hạn", cls: "border-rose-200 bg-rose-50 text-rose-700" };
}

export function AdminUserOtpDetails({
  customer,
  canWrite,
}: {
  customer: AdminCustomer;
  canWrite: boolean;
}) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [stored, setStored] = useState<Data>(empty);
  const [loadedKey, setLoadedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [accountSelectKey, setAccountSelectKey] = useState(0);
  const [selectedAccount, setSelectedAccount] = useState<PortalAccountOption | null>(null);
  const [expiresAtInput, setExpiresAtInput] = useState(() =>
    portalDateTimeInput(portalRenewalExpiry(new Date().toISOString())),
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedEventId, setCopiedEventId] = useState<string | null>(null);
  const [operation, setOperation] = useState<{ grant: PortalGrant; action: PortalGrantAction } | null>(null);
  const [showRevoked, setShowRevoked] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const generation = useRef(0);

  const queryKey = JSON.stringify({
    page,
    customerId: customer.id,
  });
  const data = loadedKey === queryKey ? stored : empty;
  const approved = customer.approval_status === "APPROVED" && customer.is_active;
  const customerLabel = [...new Set([customer.name, customer.contact || customer.email].filter(Boolean))].join(" · ") || "—";

  const visibleGrants = data.grants.filter((grant) => showRevoked || grant.status !== "REVOKED");
  const revokedCount = data.grants.filter((grant) => grant.status === "REVOKED").length;
  const activeGrantCount = data.grants.filter((grant) => grant.status !== "REVOKED").length;

  const load = useCallback(
    async (signal: AbortSignal) => {
      const current = ++generation.current;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          page: String(page),
          customerId: customer.id,
        });
        const response = await fetch(`/api/admin/otp/customers?${params}`, {
          cache: "no-store",
          signal,
        });
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.message || "Không tải được gói và nhật ký.");
        if (!signal.aborted && current === generation.current) {
          setStored(result);
          setNow(Date.now());
          setLoadedKey(queryKey);
        }
      } catch (err) {
        if (!signal.aborted && current === generation.current)
          setError(err instanceof Error ? err.message : "Lỗi kết nối.");
      } finally {
        if (!signal.aborted && current === generation.current)
          setLoading(false);
      }
    },
    [page, customer.id, queryKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load, revision]);

  async function mutate(body: unknown, success = "Đã cấp gói cho khách.") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/otp/grants", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...csrfHeader("admin_csrf"),
        },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.message || "Chưa cập nhật được gói.");
      setNotice(success);
      setRevision((value) => value + 1);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi kết nối.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!selectedAccount) {
      setError("Chọn một acc đang hoạt động trong kho trước khi lưu.");
      return;
    }
    const values = new FormData(event.currentTarget);
    const expires = new Date(`${values.get("expiresAt")}+07:00`);
    if (!Number.isFinite(expires.getTime())) {
      setError("Ngày hết hạn chưa hợp lệ.");
      return;
    }
    const expiryError = portalExpiryError(expires.toISOString());
    if (expiryError) {
      setError(expiryError);
      return;
    }
    const ok = await mutate({
      action: "ASSIGN",
      customerId: customer.id,
      email: selectedAccount.email,
      expiresAt: expires.toISOString(),
    });
    if (ok) {
      setSelectedAccount(null);
      setAccountSelectKey((k) => k + 1);
    }
  }

  async function copyEvent(event: PortalEvent) {
    const text = [
      `Khách: ${customerLabel}`,
      `Acc: ${event.account_email || "—"}`,
      `Thiết bị web: ${event.device_type} · ${event.browser} / ${event.os}`,
      `Mã thiết bị: ${event.device_id}`,
      `Mã phiên web: ${event.session_id}`,
      `Đăng nhập web: ${portalDate(event.web_login_at)} (UTC+7)`,
      `${eventLabels[event.event_type]}: ${portalDate(event.occurred_at)} (UTC+7)`,
      `Kết quả: ${event.outcome}${event.reason ? " · " + event.reason : ""}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedEventId(event.id);
      setNotice("Đã sao chép thông tin để đối chiếu.");
      window.setTimeout(() => setCopiedEventId((cur) => (cur === event.id ? null : cur)), 2000);
    } catch {
      setError("Trình duyệt chưa cho sao chép.");
    }
  }

  return (
    <div className="space-y-5 text-slate-900">
      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          {notice}
        </p>
      )}

      {/* Quick Assign Grant Card */}
      {canWrite && (
        <form
          onSubmit={assign}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <KeyRound size={14} className="text-emerald-600" />
              Cấp gói acc OTP mới
            </h3>
            <div className="flex flex-wrap items-center gap-1">
              {[
                { label: "+7 ngày", value: () => presetExpiry(7) },
                { label: "+1 tháng", value: () => portalDateTimeInput(portalRenewalExpiry(new Date().toISOString())) },
                { label: "+3 tháng", value: () => presetExpiry(90) },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={busy || !approved}
                  onClick={() => setExpiresAtInput(preset.value())}
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-40 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr_auto] sm:items-end">
            <OtpAccountSelect key={accountSelectKey} value={selectedAccount} onSelect={setSelectedAccount} disabled={busy || !approved} />
            <label className="space-y-1 text-xs font-medium text-slate-600">
              Ngày giờ hết hạn (UTC+7)
              <input
                name="expiresAt"
                type="datetime-local"
                step="1"
                value={expiresAtInput}
                onChange={(event) => setExpiresAtInput(event.target.value)}
                required
                className="h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500"
              />
            </label>
            <button
              type="submit"
              disabled={busy || !approved || !selectedAccount}
              className="h-[38px] whitespace-nowrap rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
            >
              Cấp acc
            </button>
          </div>
          {!approved && (
            <p className="text-xs font-medium text-amber-700">
              Cần duyệt và mở tài khoản khách trước khi cấp gói OTP.
            </p>
          )}
        </form>
      )}

      {/* Assigned Grants Section */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-ink">Gói được cấp</h3>
            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-700">
              {activeGrantCount}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            {revokedCount > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showRevoked}
                  onChange={(event) => setShowRevoked(event.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Đã xóa ({revokedCount})</span>
              </label>
            )}
            <button
              type="button"
              onClick={() => setRevision((value) => value + 1)}
              disabled={loading || busy}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
              <span>Tải lại</span>
            </button>
          </div>
        </div>

        {loading && !visibleGrants.length ? (
          <p role="status" className="px-4 py-6 text-center text-xs text-slate-500">
            Đang tải gói và nhật ký…
          </p>
        ) : visibleGrants.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-slate-500">Khách chưa có gói OTP nào được cấp.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleGrants.map((grant) => {
              const badge = grantBadge(grant, now);
              return (
                <div
                  key={grant.id}
                  data-grant-id={grant.id}
                  className="flex flex-col gap-3 p-3.5 transition hover:bg-slate-50/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all font-mono text-xs font-bold text-ink">{grant.email}</span>
                      <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold", badge.cls)}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock size={12} className="shrink-0 text-slate-400" />
                      <span>Hết hạn:</span>
                      <strong className="font-semibold tabular-nums text-slate-700">{portalDate(grant.expires_at)}</strong>
                    </p>
                  </div>

                  {canWrite && grant.status === "ACTIVE" && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {(
                        [
                          ["RENEW", "Gia hạn 1 tháng", CalendarPlus],
                          ["UPDATE", "Sửa hạn", Pencil],
                          ["REVOKE", "Xóa gói", Trash2],
                        ] as const
                      ).map(([action, label, Icon]) => (
                        <button
                          key={action}
                          type="button"
                          disabled={busy || loading || (action !== "REVOKE" && (!approved || grant.account_status !== "ACTIVE"))}
                          onClick={() => {
                            setError("");
                            setNotice("");
                            setOperation({ grant, action });
                          }}
                          className={cn(
                            "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition disabled:opacity-40 cursor-pointer",
                            action === "REVOKE"
                              ? "border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                              : action === "RENEW"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                          )}
                        >
                          <Icon size={13} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Customer Events & Devices Section */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <MonitorSmartphone size={15} className="text-slate-500" />
            <h3 className="text-sm font-bold text-ink">Nhật ký khách & thiết bị</h3>
          </div>
          <span className="text-[11px] font-medium text-slate-500">Trang {page}</span>
        </div>

        {!loading && !data.events.length ? (
          <p className="px-4 py-6 text-center text-xs text-slate-500">Khách chưa có hoạt động nào được ghi nhận.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.events.map((event) => {
              const ok = event.outcome === "SUCCESS";
              const copied = copiedEventId === event.id;
              return (
                <div key={event.id} className="flex flex-col gap-2 p-3.5 text-xs transition hover:bg-slate-50/50 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                          ok
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-rose-200 bg-rose-50 text-rose-700",
                        )}
                      >
                        {ok ? "Thành công" : event.outcome === "DENIED" ? "Bị chặn" : "Lỗi"}
                      </span>
                      <span className="font-semibold text-ink">{eventLabels[event.event_type]}</span>
                      {event.account_email && (
                        <span className="break-all rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                          {event.account_email}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                      <span>{event.device_type} · {event.browser} / {event.os}</span>
                      <span className="font-mono text-slate-400" title={event.device_id}>TB {event.device_id.slice(0, 8)}</span>
                      <span className="font-mono text-slate-400" title={event.session_id}>Phiên {event.session_id.slice(0, 8)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                      <span>Hoạt động: <strong className="font-medium text-slate-600">{portalDate(event.occurred_at)}</strong></span>
                      <span>Đăng nhập: {portalDate(event.web_login_at)}</span>
                      {event.reason && <span className="text-rose-600">({event.reason})</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void copyEvent(event)}
                    className="inline-flex h-7 shrink-0 items-center gap-1 self-start rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-ink cursor-pointer"
                  >
                    {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    <span>Sao chép thông tin</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {(page > 1 || data.hasMore) && (
          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-4 py-2.5 text-xs">
            <button
              type="button"
              disabled={loading || page === 1}
              onClick={() => setPage((value) => value - 1)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Trang trước
            </button>
            <span className="text-slate-500">Trang {page}</span>
            <button
              type="button"
              disabled={loading || !data.hasMore}
              onClick={() => setPage((value) => value + 1)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Trang sau
            </button>
          </div>
        )}
      </section>

      {operation && (
        <AdminPortalGrantDialog
          key={`${operation.action}-${operation.grant.id}`}
          {...operation}
          busy={busy}
          error={error}
          onClose={() => {
            if (!busy) setOperation(null);
          }}
          onConfirm={async (expiresAt) => {
            const { grant, action } = operation;
            const success =
              action === "RENEW"
                ? "Đã gia hạn thêm 1 tháng cho khách."
                : action === "UPDATE"
                  ? "Đã sửa hạn sử dụng của gói."
                  : "Đã xóa gói và ngừng quyền lấy OTP của khách trên acc này.";
            if (
              await mutate(
                {
                  action,
                  grantId: grant.id,
                  customerId: customer.id,
                  expectedExpiresAt: grant.expires_at,
                  ...(expiresAt ? { expiresAt } : {}),
                },
                success,
              )
            ) {
              setOperation(null);
            }
          }}
        />
      )}
    </div>
  );
}
