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
import { grantIsUsable, portalDate, portalExpiryError } from "@/lib/otp/portal-policy";
import type { AdminCustomer } from "@/types";
import type { PortalAccountOption, PortalEvent, PortalGrant } from "@/types/otp-portal";

type Data = { grants: PortalGrant[]; events: PortalEvent[]; hasMore: boolean };
const empty: Data = { grants: [], events: [], hasMore: false };
const field =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-600";
const button =
  "rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";
const eventLabels = {
  WEB_LOGIN: "Đăng nhập web",
  WEB_LOGOUT: "Đăng xuất web",
  OTP_REQUEST: "Yêu cầu OTP",
};

export function AdminUserOtpDetails({
  customer,
  canWrite,
}: {
  customer: AdminCustomer;
  canWrite: boolean;
}) {
  const [draft, setDraft] = useState({ account: "", from: "", to: "" });
  const [filters, setFilters] = useState(draft);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [stored, setStored] = useState<Data>(empty);
  const [loadedKey, setLoadedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<PortalAccountOption | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const generation = useRef(0);
  const queryKey = JSON.stringify({
    ...filters,
    page,
    customerId: customer.id,
  });
  const data = loadedKey === queryKey ? stored : empty;
  const approved =
    customer.approval_status === "APPROVED" && customer.is_active;
  const customerLabel = [...new Set([customer.name, customer.contact || customer.email].filter(Boolean))].join(" · ") || "—";

  const load = useCallback(
    async (signal: AbortSignal) => {
      const current = ++generation.current;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          ...filters,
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
          setLoadedKey(queryKey);
        }
      } catch (error) {
        if (!signal.aborted && current === generation.current)
          setError(error instanceof Error ? error.message : "Lỗi kết nối.");
      } finally {
        if (!signal.aborted && current === generation.current)
          setLoading(false);
      }
    },
    [filters, page, customer.id, queryKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load, revision]);

  async function mutate(body: unknown) {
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
      setNotice("Đã cập nhật gói của khách.");
      setRevision((value) => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Lỗi kết nối.");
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
    await mutate({
      action: "ASSIGN",
      customerId: customer.id,
      email: selectedAccount.email,
      expiresAt: expires.toISOString(),
    });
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
      setNotice("Đã sao chép thông tin để đối chiếu.");
    } catch {
      setError("Trình duyệt chưa cho sao chép.");
    }
  }

  return (
    <div className="space-y-4 text-slate-900">
      {error && (
        <p
          role="alert"
          className="rounded-md bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {notice}
        </p>
      )}
      {canWrite && (
        <form
          onSubmit={assign}
          className="space-y-3 rounded-md border border-slate-200 bg-white p-4"
        >
          <h3 className="font-bold">acc share</h3>
          <p className="text-xs text-slate-500">
            Cấp cho {customer.name || customer.contact}. Hạn hiển thị theo giờ
            Việt Nam (UTC+7).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <OtpAccountSelect value={selectedAccount} onSelect={setSelectedAccount} disabled={busy || !approved} />
            <label className="space-y-1 text-xs">
              Ngày giờ hết hạn (UTC+7)
              <input
                name="expiresAt"
                type="datetime-local"
                aria-describedby="otp-grant-expiry-help"
                required
                className={field}
              />
              <span id="otp-grant-expiry-help" className="block text-slate-500">
                Chọn ngày giờ sau hiện tại để khách có thể sử dụng acc.
              </span>
            </label>
          </div>
          <button disabled={busy || !approved || !selectedAccount} className={button}>
            Lưu hạn sử dụng
          </button>
          {!approved && (
            <p className="text-sm text-amber-700">
              Duyệt và mở tài khoản khách trước khi cấp gói.
            </p>
          )}
        </form>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setFilters({ ...draft });
        }}
        className="grid items-end gap-3 rounded-md border border-slate-200 bg-white p-4 sm:grid-cols-4"
      >
        <label className="space-y-1 text-xs">
          Email acc ChatGPT
          <input
            value={draft.account}
            onChange={(event) =>
              setDraft({ ...draft, account: event.target.value })
            }
            className={field}
            placeholder="Lọc theo acc…"
          />
        </label>
        <label className="space-y-1 text-xs">
          Từ ngày
          <input
            type="date"
            value={draft.from}
            onChange={(event) =>
              setDraft({ ...draft, from: event.target.value })
            }
            className={field}
          />
        </label>
        <label className="space-y-1 text-xs">
          Đến ngày
          <input
            type="date"
            value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
            className={field}
          />
        </label>
        <div className="flex gap-2">
          <button disabled={loading} className={button}>
            Lọc
          </button>
          <button
            type="button"
            onClick={() => setRevision((value) => value + 1)}
            disabled={loading}
            className="rounded-md border px-3 py-2 text-sm"
          >
            Tải lại
          </button>
        </div>
      </form>
      {loading && (
        <p role="status" className="text-sm text-slate-500">
          Đang tải gói và nhật ký…
        </p>
      )}
      <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <h3 className="border-b p-4 font-bold">Gói được cấp</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="p-3">Acc ChatGPT</th>
                <th className="p-3">Hết hạn (UTC+7)</th>
                <th className="p-3">Trạng thái</th>
                {canWrite && <th className="p-3">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {data.grants.map((grant) => (
                <tr key={grant.id} className="border-t">
                  <td className="p-3 font-mono text-xs">{grant.email}</td>
                  <td className="whitespace-nowrap p-3 text-xs">
                    {portalDate(grant.expires_at)}
                  </td>
                  <td className="p-3 text-xs">
                    {grantIsUsable(grant)
                      ? "Còn hạn"
                      : grant.status === "REVOKED"
                        ? "Đã ngừng OTP"
                        : "Hết hạn / acc tạm dừng"}
                  </td>
                  {canWrite && (
                    <td className="p-3">
                      {grant.status === "ACTIVE" && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void mutate({ action: "REVOKE", grantId: grant.id })
                          }
                          className="text-xs font-semibold text-rose-700 underline"
                        >
                          Ngừng cấp OTP
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !data.grants.length && (
          <p className="p-4 text-sm text-slate-500">Chưa có gói khớp bộ lọc.</p>
        )}
      </section>
      <section className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="border-b p-4">
          <h3 className="font-bold">Nhật ký khách & thiết bị</h3>
          <p className="mt-1 text-xs text-slate-500">
            Đăng nhập web và lấy OTP được ghi tự động. Dùng ngày giờ và thông
            tin trình duyệt để bạn đối chiếu phiên ChatGPT.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">Acc / hoạt động</th>
                <th className="p-3">Thiết bị web</th>
                <th className="p-3">Đăng nhập web (UTC+7)</th>
                <th className="p-3">Thời điểm hoạt động (UTC+7)</th>
                <th className="p-3">Kết quả</th>
                <th className="p-3">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {data.events.map((event) => (
                <tr key={event.id} className="border-t align-top">
                  <td className="p-3">
                    <p className="break-all font-mono">
                      {event.account_email || "—"}
                    </p>
                    <p className="mt-1">{eventLabels[event.event_type]}</p>
                  </td>
                  <td className="p-3">
                    <p>
                      {event.device_type} · {event.browser} / {event.os}
                    </p>
                    <p
                      className="mt-1 font-mono text-slate-400"
                      title={event.device_id}
                    >
                      Thiết bị {event.device_id.slice(0, 8)}
                    </p>
                    <p
                      className="font-mono text-slate-400"
                      title={event.session_id}
                    >
                      Phiên {event.session_id.slice(0, 8)}
                    </p>
                  </td>
                  <td className="whitespace-nowrap p-3">
                    {portalDate(event.web_login_at)}
                    <p className="mt-1 text-slate-400">
                      Gần nhất: {portalDate(event.last_seen_at)}
                    </p>
                    {event.revoked_at && (
                      <p className="mt-1 text-slate-400">
                        Đã đăng xuất / thu hồi trên web
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap p-3">
                    {portalDate(event.occurred_at)}
                  </td>
                  <td className="p-3">
                    <p
                      className={
                        event.outcome === "SUCCESS"
                          ? "text-emerald-700"
                          : "text-rose-700"
                      }
                    >
                      {event.outcome === "SUCCESS"
                        ? "Thành công"
                        : event.outcome === "DENIED"
                          ? "Bị chặn"
                          : "Lỗi"}
                    </p>
                    {event.reason && (
                      <p className="mt-1 text-slate-400">{event.reason}</p>
                    )}
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() => void copyEvent(event)}
                      className="whitespace-nowrap underline"
                    >
                      Sao chép thông tin
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !data.events.length && (
          <p className="p-4 text-sm text-slate-500">
            Chưa có hoạt động khớp bộ lọc.
          </p>
        )}
      </section>
      <div className="flex items-center justify-end gap-3 text-sm">
        <button
          type="button"
          disabled={loading || page === 1}
          onClick={() => setPage((value) => value - 1)}
          className="rounded-md border px-3 py-2 disabled:opacity-40"
        >
          Trang trước
        </button>
        <span>Trang {page}</span>
        <button
          type="button"
          disabled={loading || !data.hasMore}
          onClick={() => setPage((value) => value + 1)}
          className="rounded-md border px-3 py-2 disabled:opacity-40"
        >
          Trang sau
        </button>
      </div>
    </div>
  );
}
