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
  Plus,
  RefreshCw,
  Trash2,
  X,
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
    return { label: "Đã xóa", cls: "border-slate-200 bg-slate-100 text-slate-600" };
  }
  if (grant.account_status !== "ACTIVE") {
    return { label: "Acc dừng", cls: "border-amber-200 bg-amber-50 text-amber-700" };
  }
  if (Date.parse(grant.assigned_at) > now) {
    return { label: "Chưa bắt đầu", cls: "border-blue-200 bg-blue-50 text-blue-700" };
  }
  if (grantIsUsable(grant, now)) {
    const remainingMs = Date.parse(grant.expires_at) - now;
    if (remainingMs <= 3 * 86_400_000) {
      return { label: "Sắp hết hạn", cls: "border-amber-200 bg-amber-50 text-amber-700" };
    }
    return { label: "Còn hạn", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  }
  return { label: "Hết hạn", cls: "border-rose-200 bg-rose-50 text-rose-700" };
}

export function AdminUserOtpDetails({
  customer,
  canWrite,
  defaultOpenAssign = false,
  onGrantsChanged,
}: {
  customer: AdminCustomer;
  canWrite: boolean;
  defaultOpenAssign?: boolean;
  onGrantsChanged?: (grants: PortalGrant[]) => void;
}) {
  const approved = customer.approval_status === "APPROVED" && customer.is_active;
  const [activeTab, setActiveTab] = useState<"grants" | "logs">("grants");
  const [showAssignForm, setShowAssignForm] = useState(defaultOpenAssign && approved);
  const onGrantsChangedRef = useRef(onGrantsChanged);
  useEffect(() => {
    onGrantsChangedRef.current = onGrantsChanged;
  }, [onGrantsChanged]);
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
          if (Array.isArray(result.grants)) {
            onGrantsChangedRef.current?.(result.grants as PortalGrant[]);
          }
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
      setShowAssignForm(false);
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
    <div className="space-y-4 text-slate-900">
      {/* Clean 2-Tab Switcher + Reload */}
      <div className="flex items-center gap-2">
        <div className="grid flex-1 grid-cols-2 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
          <button
            type="button"
            onClick={() => setActiveTab("grants")}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition cursor-pointer",
              activeTab === "grants"
                ? "bg-white text-ink shadow-xs"
                : "text-slate-600 hover:text-ink",
            )}
          >
            <KeyRound size={14} className={activeTab === "grants" ? "text-emerald-600" : "text-slate-400"} />
            <span>Gói OTP</span>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
              {activeGrantCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition cursor-pointer",
              activeTab === "logs"
                ? "bg-white text-ink shadow-xs"
                : "text-slate-600 hover:text-ink",
            )}
          >
            <MonitorSmartphone size={14} className={activeTab === "logs" ? "text-blue-600" : "text-slate-400"} />
            <span>Nhật ký</span>
            {data.events.length > 0 && (
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
                {data.events.length}
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setRevision((value) => value + 1)}
          disabled={loading || busy}
          aria-label="Tải lại dữ liệu"
          title="Tải lại"
          className="grid h-11 w-11 sm:h-10 sm:w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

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

      {/* TAB 1: OTP GRANTS */}
      {activeTab === "grants" ? (
        <div className="space-y-3">
          {/* Action button to reveal assign form cleanly */}
          {canWrite && (
            !showAssignForm ? (
              <button
                type="button"
                disabled={!approved}
                onClick={() => setShowAssignForm(true)}
                className="flex h-11 sm:h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 text-sm font-semibold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
              >
                <Plus size={16} />
                <span>{approved ? "Cấp gói acc OTP mới" : "Duyệt & mở tài khoản để cấp gói"}</span>
              </button>
            ) : (
              <form
                onSubmit={assign}
                className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink">Cấp acc OTP mới</h3>
                  <button
                    type="button"
                    onClick={() => setShowAssignForm(false)}
                    aria-label="Đóng khung cấp acc"
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <OtpAccountSelect
                  key={accountSelectKey}
                  value={selectedAccount}
                  onSelect={setSelectedAccount}
                  disabled={busy || !approved}
                />

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className="text-xs font-medium text-slate-600">
                      Hạn sử dụng (UTC+7)
                    </label>
                    <div className="flex items-center gap-1">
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
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700 cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    name="expiresAt"
                    type="datetime-local"
                    step="1"
                    value={expiresAtInput}
                    onChange={(event) => setExpiresAtInput(event.target.value)}
                    required
                    className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAssignForm(false)}
                    className="h-11 sm:h-10 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !approved || !selectedAccount}
                    className="h-11 sm:h-10 rounded-xl bg-emerald-600 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                  >
                    Cấp acc
                  </button>
                </div>
              </form>
            )
          )}

          {/* Active Grants List */}
          {loading && !visibleGrants.length ? (
            <p role="status" className="py-8 text-center text-xs text-slate-500">
              Đang tải gói OTP…
            </p>
          ) : visibleGrants.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-slate-700">Chưa có gói OTP nào</p>
              <p className="mt-1 text-xs text-slate-500">Bấm nút &quot;Cấp gói acc OTP mới&quot; ở trên để cấp cho khách.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleGrants.map((grant) => {
                const badge = grantBadge(grant, now);
                return (
                  <div
                    key={grant.id}
                    data-grant-id={grant.id}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-all font-mono text-sm font-bold text-ink">{grant.email}</p>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <Clock size={13} className="shrink-0 text-slate-400" />
                          <span>Hết hạn:</span>
                          <strong className="font-semibold tabular-nums text-slate-700">
                            {portalDate(grant.expires_at)}
                          </strong>
                        </p>
                      </div>
                      <span className={cn("shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", badge.cls)}>
                        {badge.label}
                      </span>
                    </div>

                    {canWrite && grant.status === "ACTIVE" && (
                      <div className="grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          disabled={busy || loading || !approved || grant.account_status !== "ACTIVE"}
                          onClick={() => {
                            setError("");
                            setNotice("");
                            setOperation({ grant, action: "RENEW" });
                          }}
                          className="inline-flex h-10 sm:h-9 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                        >
                          <CalendarPlus size={14} />
                          <span>+1 tháng</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy || loading || !approved || grant.account_status !== "ACTIVE"}
                          onClick={() => {
                            setError("");
                            setNotice("");
                            setOperation({ grant, action: "UPDATE" });
                          }}
                          className="inline-flex h-10 sm:h-9 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Pencil size={13} />
                          <span>Sửa hạn</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy || loading}
                          onClick={() => {
                            setError("");
                            setNotice("");
                            setOperation({ grant, action: "REVOKE" });
                          }}
                          className="inline-flex h-10 sm:h-9 items-center justify-center gap-1 rounded-xl border border-rose-200 bg-white px-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span>Xóa gói</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {revokedCount > 0 && (
            <label className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-500 cursor-pointer">
              <input
                type="checkbox"
                checked={showRevoked}
                onChange={(event) => setShowRevoked(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Hiển thị gói đã xóa ({revokedCount})</span>
            </label>
          )}
        </div>
      ) : (
        /* TAB 2: ACTIVITY LOGS */
        <div className="space-y-2.5">
          {loading && !data.events.length ? (
            <p role="status" className="py-8 text-center text-xs text-slate-500">
              Đang tải nhật ký…
            </p>
          ) : !data.events.length ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-slate-700">Chưa có lịch sử hoạt động</p>
              <p className="mt-1 text-xs text-slate-500">Đăng nhập web và lấy OTP của khách sẽ hiện tại đây.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.events.map((event) => {
                const ok = event.outcome === "SUCCESS";
                const copied = copiedEventId === event.id;
                return (
                  <div
                    key={event.id}
                    className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                            ok
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700",
                          )}
                        >
                          {ok ? "Thành công" : event.outcome === "DENIED" ? "Bị chặn" : "Lỗi"}
                        </span>
                        <span className="font-semibold text-ink">{eventLabels[event.event_type]}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => void copyEvent(event)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 cursor-pointer"
                      >
                        {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                        <span>{copied ? "Đã copy" : "Copy"}</span>
                      </button>
                    </div>

                    {event.account_email && (
                      <p className="break-all font-mono text-xs font-medium text-slate-700">
                        {event.account_email}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>{event.device_type} · {event.browser} / {event.os}</span>
                      <span className="tabular-nums text-slate-600">{portalDate(event.occurred_at)}</span>
                    </div>

                    {event.reason && <p className="text-[11px] text-rose-600">Lý do: {event.reason}</p>}
                  </div>
                );
              })}
            </div>
          )}

          {(page > 1 || data.hasMore) && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <button
                type="button"
                disabled={loading || page === 1}
                onClick={() => setPage((value) => value - 1)}
                className="h-10 sm:h-9 rounded-xl border border-slate-200 bg-white px-3.5 font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Trang trước
              </button>
              <span className="text-slate-500">Trang {page}</span>
              <button
                type="button"
                disabled={loading || !data.hasMore}
                onClick={() => setPage((value) => value + 1)}
                className="h-10 sm:h-9 rounded-xl border border-slate-200 bg-white px-3.5 font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Trang sau
              </button>
            </div>
          )}
        </div>
      )}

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
