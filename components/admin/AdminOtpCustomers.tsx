"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { csrfHeader } from "@/lib/client/csrf";
import { grantIsUsable, portalDate } from "@/lib/otp/portal-policy";
import type {
  PortalCustomer,
  PortalEvent,
  PortalGrant,
} from "@/types/otp-portal";

type Data = {
  customers: PortalCustomer[];
  grants: PortalGrant[];
  events: PortalEvent[];
  hasMore: boolean;
};
const blank: Data = { customers: [], grants: [], events: [], hasMore: false };
const field =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-600";
const button =
  "rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";
const eventLabels = {
  WEB_LOGIN: "Đăng nhập web",
  WEB_LOGOUT: "Đăng xuất web",
  OTP_REQUEST: "Yêu cầu OTP",
};

export function AdminOtpCustomers() {
  const [storedData, setData] = useState<Data>(blank);
  const [draft, setDraft] = useState({ q: "", account: "", from: "", to: "" });
  const [filters, setFilters] = useState({ ...draft, customerId: "" });
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const generation = useRef(0);
  const [revision, setRevision] = useState(0);
  const [loadedKey, setLoadedKey] = useState("");
  const filterKey = JSON.stringify({ ...filters, page });
  const data = loadedKey === filterKey ? storedData : blank;
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const current = ++generation.current;
      const params = new URLSearchParams({ ...filters, page: String(page) });
      try {
        const response = await fetch(`/api/admin/otp/customers?${params}`, {
          cache: "no-store",
          signal,
        });
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.message || "Không tải được dữ liệu.");
        if (current === generation.current && !signal?.aborted) {
          setData(result);
          setLoadedKey(filterKey);
        }
      } catch (error) {
        if (current === generation.current && !signal?.aborted)
          setError(error instanceof Error ? error.message : "Lỗi kết nối.");
      } finally {
        if (current === generation.current && !signal?.aborted)
          setLoading(false);
      }
    },
    [filters, page, filterKey],
  );
  useEffect(() => {
    const controller = new AbortController();
    // Start after effect setup; an aborted Strict Mode setup never sends a fetch.
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load, revision]);
  async function mutate(url: string, body: unknown, method = "POST") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(url, {
        method,
        headers: {
          "content-type": "application/json",
          ...csrfHeader("admin_csrf"),
        },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.message || "Chưa cập nhật được.");
      setNotice("Đã cập nhật.");
      setRevision((current) => current + 1);
      return result;
    } catch (error) {
      setError(error instanceof Error ? error.message : "Lỗi kết nối.");
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const result = await mutate(
      "/api/admin/otp/customers",
      Object.fromEntries(values),
    );
    if (result) {
      form.reset();
      setPage(1);
      setFilters({
        q: "",
        account: "",
        from: "",
        to: "",
        customerId: result.customer.id,
      });
      setDraft({ q: "", account: "", from: "", to: "" });
    }
  }
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const local = String(values.get("expiresAt") || "");
    const expires = new Date(`${local}+07:00`);
    if (!Number.isFinite(expires.getTime())) {
      setError("Ngày hết hạn chưa hợp lệ.");
      return;
    }
    await mutate("/api/admin/otp/grants", {
      action: "ASSIGN",
      customerId: filters.customerId,
      email: values.get("email"),
      expiresAt: expires.toISOString(),
    });
  }
  function chooseCustomer(id: string) {
    setLoading(true);
    setPage(1);
    setFilters((current) => ({ ...current, customerId: id }));
  }
  async function copyEvent(event: PortalEvent) {
    const text = [
      `Khách: ${event.customer_name || event.customer_email || "—"} · ${event.phone || ""}`,
      `Acc: ${event.account_email || "—"}`,
      `Thiết bị web: ${event.device_type} · ${event.browser} / ${event.os} · ${event.device_id}`,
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
    <div className="space-y-6 text-slate-900">
      <header>
        <h2 className="text-xl font-bold">Khách hàng, gói và thiết bị</h2>
        <p className="mt-1 text-sm text-slate-500">
          Tự ghi nhận đăng nhập web và lấy OTP. Đối chiếu thông tin với phiên
          ChatGPT trước khi bạn tự thu hồi. Thời gian hiển thị theo Việt Nam
          (UTC+7).
        </p>
      </header>
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      <form
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setFilters({ ...draft, customerId: "" });
          setError("");
        }}
      >
        <label className="space-y-1 text-xs">
          Khách / SĐT / email
          <input
            aria-label="Tìm khách"
            value={draft.q}
            onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            placeholder="Tìm khách…"
            className={field}
          />
        </label>
        <label className="space-y-1 text-xs">
          Email acc ChatGPT
          <input
            value={draft.account}
            onChange={(event) =>
              setDraft({ ...draft, account: event.target.value })
            }
            placeholder="Lọc theo acc…"
            className={field}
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
        <div className="flex items-end gap-2">
          <button className={button} disabled={loading}>
            Lọc
          </button>
          <button
            className="rounded-lg border px-3 py-2 text-sm"
            type="button"
            onClick={() => void load()}
            disabled={loading}
          >
            Tải lại
          </button>
        </div>
      </form>
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={createCustomer}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <h3 className="font-bold">Tạo tài khoản bằng SĐT</h3>
          <p className="text-xs text-slate-500">
            Tài khoản do bạn tạo được duyệt ngay. Gửi thông tin đăng nhập cho
            khách bằng kênh riêng.
          </p>
          <input
            name="name"
            aria-label="Tên khách"
            required
            minLength={2}
            maxLength={100}
            placeholder="Tên khách"
            className={field}
          />
          <input
            name="phone"
            aria-label="Số điện thoại"
            required
            type="tel"
            placeholder="Số điện thoại Zalo"
            className={field}
          />
          <input
            name="password"
            aria-label="Mật khẩu ban đầu"
            required
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            placeholder="Mật khẩu ban đầu · tối thiểu 12 ký tự"
            className={field}
          />
          <button disabled={busy} className={button}>
            Tạo tài khoản khách
          </button>
        </form>
        <form
          onSubmit={assign}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
        >
          <h3 className="font-bold">Cấp acc / gia hạn</h3>
          <select
            aria-label="Chọn khách"
            value={filters.customerId}
            onChange={(event) => chooseCustomer(event.target.value)}
            className={field}
          >
            <option value="">Chọn khách để cấp gói</option>
            {filters.customerId &&
              !data.customers.some(
                (customer) => customer.id === filters.customerId,
              ) && (
                <option value={filters.customerId}>
                  Khách đang chọn · {filters.customerId.slice(0, 8)}
                </option>
              )}
            {data.customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name} · {customer.phone || customer.email}
              </option>
            ))}
          </select>
          <input
            name="email"
            aria-label="Email acc cấp cho khách"
            type="email"
            required
            placeholder="Email acc trong kho OTP"
            className={field}
          />
          <label className="block space-y-1 text-xs">
            Ngày giờ hết hạn (UTC+7)
            <input
              name="expiresAt"
              type="datetime-local"
              required
              className={field}
            />
          </label>
          <button disabled={busy || !filters.customerId} className={button}>
            Lưu hạn sử dụng
          </button>
          <p className="text-xs text-slate-500">
            Hạn mới thay thế hạn đã lưu cho đúng khách và acc được chọn.
          </p>
        </form>
      </div>
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <h3 className="border-b p-4 font-bold">Khách hàng</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="p-3">Khách</th>
                <th className="p-3">SĐT Zalo / liên hệ</th>
                <th className="p-3">Trạng thái</th>
                <th className="p-3">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {data.customers.map((customer) => (
                <tr key={customer.id} className="border-t">
                  <td className="p-3 font-medium">{customer.name}</td>
                  <td className="p-3">
                    {customer.phone ? (
                      <a
                        href={`https://zalo.me/${customer.phone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#0068FF] underline"
                      >
                        {customer.phone}
                      </a>
                    ) : (
                      customer.email
                    )}
                  </td>
                  <td className="p-3">
                    {customer.approval_status === "PENDING"
                      ? "Chờ duyệt"
                      : customer.approval_status === "REJECTED"
                        ? "Đã từ chối"
                        : customer.is_active
                          ? "Đã duyệt"
                          : "Tạm khóa"}
                  </td>
                  <td className="flex flex-wrap gap-3 p-3">
                    <button
                      className="font-semibold underline"
                      onClick={() => chooseCustomer(customer.id)}
                    >
                      Xem gói & nhật ký
                    </button>
                    {customer.approval_status === "PENDING" && (
                      <>
                        <button
                          disabled={busy}
                          className="text-emerald-700 underline"
                          onClick={() =>
                            void mutate(
                              "/api/admin/users",
                              { customerId: customer.id, action: "APPROVE" },
                              "PATCH",
                            )
                          }
                        >
                          Duyệt
                        </button>
                        <button
                          disabled={busy}
                          className="text-rose-700 underline"
                          onClick={() =>
                            void mutate(
                              "/api/admin/users",
                              { customerId: customer.id, action: "REJECT" },
                              "PATCH",
                            )
                          }
                        >
                          Từ chối
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.customers.length && (
            <p className="p-5 text-sm text-slate-500">
              Không có khách khớp bộ lọc.
            </p>
          )}
        </div>
      </section>
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b p-4">
          <h3 className="font-bold">
            Gói được cấp {filters.customerId ? "cho khách đang chọn" : ""}
          </h3>
          {filters.customerId && (
            <button
              className="text-xs underline"
              onClick={() => chooseCustomer("")}
            >
              Xem tất cả khách
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="p-3">Acc ChatGPT</th>
                <th className="p-3">Khách</th>
                <th className="p-3">Hết hạn (UTC+7)</th>
                <th className="p-3">Trạng thái</th>
                <th className="p-3">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {data.grants.map((grant) => (
                <tr key={grant.id} className="border-t">
                  <td className="p-3 font-mono text-xs">{grant.email}</td>
                  <td className="p-3">
                    {grant.customer_name || grant.customer_id.slice(0, 8)}
                    <p className="mt-1 text-xs text-slate-500">
                      {grant.customer_contact}
                    </p>
                  </td>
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
                  <td className="p-3">
                    {grant.status === "ACTIVE" && (
                      <button
                        disabled={busy}
                        className="text-xs font-semibold text-rose-700 underline"
                        onClick={() =>
                          void mutate("/api/admin/otp/grants", {
                            action: "REVOKE",
                            grantId: grant.id,
                          })
                        }
                      >
                        Ngừng cấp OTP
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.grants.length && (
            <p className="p-5 text-sm text-slate-500">
              Chưa có gói khớp bộ lọc.
            </p>
          )}
        </div>
      </section>
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b p-4">
          <h3 className="font-bold">Nhật ký khách & thiết bị</h3>
          <p className="mt-1 text-xs text-slate-500">
            Mã thiết bị nhận diện hồ sơ trình duyệt trên web. Mỗi phiên đăng
            nhập có mã riêng; lịch sử được giữ khi đăng xuất hoặc hết hạn.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">Khách</th>
                <th className="p-3">Acc / hoạt động</th>
                <th className="p-3">Thiết bị web</th>
                <th className="p-3">Đăng nhập web (UTC+7)</th>
                <th className="p-3">Thời điểm hoạt động (UTC+7)</th>
                <th className="p-3">Kết quả</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {data.events.map((event) => (
                <tr key={event.id} className="border-t align-top">
                  <td className="p-3">
                    <p className="font-semibold">
                      {event.customer_name || event.customer_email}
                    </p>
                    <p className="mt-1 text-slate-500">
                      {event.phone || event.customer_email}
                    </p>
                  </td>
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
                    <span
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
                    </span>
                    {event.reason && (
                      <p className="mt-1 text-slate-400">{event.reason}</p>
                    )}
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() => void copyEvent(event)}
                      className="whitespace-nowrap font-semibold underline"
                    >
                      Sao chép thông tin
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.events.length && (
            <p className="p-5 text-sm text-slate-500">
              Chưa có nhật ký khớp bộ lọc.
            </p>
          )}
        </div>
      </section>
      <footer className="flex items-center justify-between text-sm">
        <button
          disabled={page <= 1 || loading}
          onClick={() => setPage(page - 1)}
          className="rounded-lg border bg-white px-4 py-2 disabled:opacity-40"
        >
          Trang trước
        </button>
        <span>
          Trang {page} · tối đa 50 dòng mỗi bảng{loading ? " · Đang tải…" : ""}
        </span>
        <button
          disabled={!data.hasMore || loading}
          onClick={() => setPage(page + 1)}
          className="rounded-lg border bg-white px-4 py-2 disabled:opacity-40"
        >
          Trang sau
        </button>
      </footer>
    </div>
  );
}
