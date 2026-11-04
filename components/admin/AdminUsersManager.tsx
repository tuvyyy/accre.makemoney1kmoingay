"use client";

import {
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Search,
  ShieldCheck,
  Table2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";
import type { AdminCustomer, CustomerApprovalStatus } from "@/types";
import { AdminUserOtpDetails } from "@/components/admin/AdminUserOtpDetails";
import { normalizePhone } from "@/lib/otp/portal-policy";

type UserAction = "APPROVE" | "REJECT" | "SUSPEND" | "REACTIVATE";
type Filter = "ALL" | CustomerApprovalStatus | "SUSPENDED";

const statusLabels: Record<CustomerApprovalStatus, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
};

function displayStatus(customer: AdminCustomer) {
  if (customer.approval_status === "APPROVED" && !customer.is_active) return "Tạm khóa";
  return statusLabels[customer.approval_status];
}

function StatusBadge({ customer }: { customer: AdminCustomer }) {
  const label = displayStatus(customer);
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold",
        label === "Đã duyệt" && "border-emerald-200 bg-emerald-50 text-emerald-700",
        label === "Chờ duyệt" && "border-amber-200 bg-amber-50 text-amber-700",
        label === "Đã từ chối" && "border-rose-200 bg-rose-50 text-rose-700",
        label === "Tạm khóa" && "border-slate-300 bg-slate-100 text-slate-700",
      )}
    >
      {label}
    </span>
  );
}

function formatCustomerDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Không rõ"
    : new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(date);
}

export function AdminUsersManager({
  initialCustomers,
  initialQuery = "",
  otpPortal = false,
  canWrite = true,
}: {
  initialCustomers: AdminCustomer[];
  initialQuery?: string;
  otpPortal?: boolean;
  canWrite?: boolean;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState(initialQuery);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [otpRevision, setOtpRevision] = useState(0);

  // Edit customer modal state
  const [editingCustomer, setEditingCustomer] = useState<AdminCustomer | null>(null);
  const [editForm, setEditForm] = useState({ name: "", phone: "", email: "", password: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);

  useEffect(() => {
    if (selectedCustomerId) {
      document.getElementById("customer-otp-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedCustomerId]);

  useEffect(() => {
    if (!editingCustomer) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditingCustomer(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [editingCustomer]);

  function openEditModal(customer: AdminCustomer) {
    setEditingCustomer(customer);
    setEditForm({
      name: customer.name ?? "",
      phone: customer.phone || customer.contact || "",
      email: customer.email ?? "",
      password: "",
    });
    setEditError(null);
    setShowPassword(false);
  }

  async function saveEditCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingCustomer) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({
          customerId: editingCustomer.id,
          action: "UPDATE",
          name: editForm.name,
          phone: editForm.phone,
          email: editForm.email,
          password: editForm.password || undefined,
        }),
      });
      const result = await response.json().catch(() => ({ message: "Không thể lưu thông tin." }));
      if (!response.ok || !result.data) {
        throw new Error(result.message || "Không thể lưu thông tin.");
      }
      const updated = result.data as AdminCustomer;
      setCustomers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setEditingCustomer(null);
      setNotice({
        tone: "success",
        text: `Đã cập nhật thông tin tài khoản "${updated.name || updated.contact}".`,
      });
      setOtpRevision((v) => v + 1);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Không thể lưu thông tin.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setCreating(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify(Object.fromEntries(values)),
      });
      const result = await response.json().catch(() => ({ message: "Không thể tạo tài khoản." }));
      if (!response.ok || !result.data) throw new Error(result.message || "Không thể tạo tài khoản.");
      const customer = result.data as AdminCustomer;
      setCustomers((current) => [customer, ...current.filter((item) => item.id !== customer.id)]);
      setFilter("ALL");
      setQuery("");
      form.reset();
      setShowCreate(false);
      setSelectedCustomerId(customer.id);
      setOtpRevision((value) => value + 1);
      setNotice({
        tone: "success",
        text: "Đã tạo và duyệt tài khoản. Khách có thể đăng nhập bằng SĐT; bạn cấp gói OTP cho khách ở bên dưới.",
      });
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Không thể tạo tài khoản." });
    } finally {
      setCreating(false);
    }
  }

  const counts = useMemo(
    () => ({
      all: customers.length,
      pending: customers.filter((item) => item.approval_status === "PENDING").length,
      approved: customers.filter((item) => item.approval_status === "APPROVED" && item.is_active).length,
      suspended: customers.filter((item) => item.approval_status === "APPROVED" && !item.is_active).length,
      rejected: customers.filter((item) => item.approval_status === "REJECTED").length,
    }),
    [customers],
  );

  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("vi");
    return customers.filter((customer) => {
      const matchesFilter =
        filter === "ALL" ||
        (filter === "SUSPENDED" && customer.approval_status === "APPROVED" && !customer.is_active) ||
        (filter !== "SUSPENDED" &&
          customer.approval_status === filter &&
          (filter !== "APPROVED" || customer.is_active));
      const matchesQuery =
        !term ||
        [customer.name, customer.email, customer.contact, customer.phone].some((value) =>
          value?.toLocaleLowerCase("vi").includes(term),
        );
      return matchesFilter && matchesQuery;
    });
  }, [customers, filter, query]);

  async function updateCustomer(customerId: string, action: UserAction) {
    setBusyId(customerId);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ customerId, action }),
      });
      const result = await response.json().catch(() => ({ message: "Không thể cập nhật tài khoản." }));
      if (!response.ok || !result.data) throw new Error(result.message ?? "Không thể cập nhật tài khoản.");
      setCustomers((current) => current.map((item) => (item.id === customerId ? (result.data as AdminCustomer) : item)));
      setOtpRevision((value) => value + 1);
      setNotice({ tone: "success", text: "Đã cập nhật tài khoản." });
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Không thể cập nhật tài khoản." });
    } finally {
      setBusyId(null);
    }
  }

  const filters: Array<{ value: Filter; label: string; count: number }> = [
    { value: "ALL", label: "Tất cả", count: counts.all },
    { value: "PENDING", label: "Chờ duyệt", count: counts.pending },
    { value: "APPROVED", label: "Đang hoạt động", count: counts.approved },
    { value: "SUSPENDED", label: "Tạm khóa", count: counts.suspended },
    { value: "REJECTED", label: "Đã từ chối", count: counts.rejected },
  ];

  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={cn(
            "rounded-md border px-4 py-3 text-sm font-semibold",
            notice.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700",
          )}
        >
          {notice.text}
        </div>
      )}

      {/* Filter Tabs + Search + Button "Tạo tài khoản" */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex gap-2 overflow-x-auto">
          {filters.map((item) => (
            <button
              className={cn(
                "inline-flex min-w-max items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition",
                filter === item.value
                  ? "border-ink bg-ink text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-400",
              )}
              key={item.value}
              onClick={() => setFilter(item.value)}
              type="button"
            >
              {item.label}
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px]",
                  filter === item.value ? "bg-white/15" : "bg-slate-100",
                )}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-ink outline-none transition focus:border-slate-500"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm tên, email hoặc liên hệ"
              value={query}
            />
          </div>

          {otpPortal && canWrite && (
            <button
              type="button"
              onClick={() => setShowCreate((value) => !value)}
              aria-expanded={showCreate}
              aria-controls="create-customer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 transition"
            >
              <UserPlus size={16} />
              <span>{showCreate ? "Đóng tạo tài khoản" : "Tạo tài khoản"}</span>
            </button>
          )}

          {canWrite && (
            <Link
              href="/admin/otp"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 hover:border-emerald-400 transition shadow-xs"
            >
              <Table2 size={16} aria-hidden="true" />
              <span>Bảng sheet tài khoản & khách</span>
            </Link>
          )}
        </div>
      </div>

      {/* Dropdown Form for Creating Customer */}
      {showCreate && (
        <form
          id="create-customer"
          onSubmit={createCustomer}
          className="space-y-4 rounded-md border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-ink">Tạo tài khoản khách hàng</h2>
              <p className="text-sm text-slate-500">
                Tài khoản do bạn tạo được duyệt ngay. Sau đó bạn có thể cấp acc và hạn sử dụng cho khách.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X size={18} />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Tên khách hàng (tùy chọn)
              <input
                name="name"
                type="text"
                maxLength={100}
                className="h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-slate-500"
                placeholder="VD: Anh Nam, Chị Linh..."
              />
            </label>
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Số điện thoại Zalo <span className="text-rose-500">*</span>
              <input
                name="phone"
                type="tel"
                autoComplete="off"
                required
                maxLength={20}
                className="h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-slate-500"
                placeholder="VD: 0901234567"
              />
            </label>
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Mật khẩu ban đầu <span className="text-rose-500">*</span>
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                className="h-11 w-full rounded-md border border-slate-300 px-3 outline-none focus:border-slate-500"
                placeholder="Tối thiểu 12 ký tự"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-md border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {creating ? "Đang tạo…" : "Tạo tài khoản"}
            </button>
          </div>
        </form>
      )}

      {/* Users Table */}
      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Tên KH</th>
                <th className="px-4 py-3">Tài khoản</th>
                <th className="px-4 py-3">Liên hệ</th>
                <th className="px-4 py-3">Ngày đăng ký</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((customer) => {
                const busy = busyId === customer.id;
                const contactNumber = customer.phone || customer.contact;
                const normalizedContact = normalizePhone(contactNumber || "");
                return (
                  <tr className="border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition-colors" key={customer.id}>
                    {/* Cột 1: Tên KH */}
                    <td className="px-4 py-4">
                      <div className="font-semibold text-ink">
                        {customer.name?.trim() ? (
                          customer.name
                        ) : (
                          <span className="text-xs italic font-normal text-slate-400">Chưa đặt tên</span>
                        )}
                      </div>
                    </td>

                    {/* Cột 2: Tài khoản */}
                    <td className="px-4 py-4">
                      <div className="font-mono text-xs text-slate-700">
                        {customer.email || customer.contact || "-"}
                      </div>
                    </td>

                    {/* Cột 3: Liên hệ */}
                    <td className="px-4 py-4 text-slate-600">
                      {otpPortal && normalizedContact ? (
                        <a
                          href={`https://zalo.me/${normalizedContact}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline"
                        >
                          {contactNumber}
                        </a>
                      ) : (
                        <span className="text-xs">{contactNumber || customer.email || "-"}</span>
                      )}
                    </td>

                    {/* Cột 4: Ngày đăng ký */}
                    <td className="px-4 py-4 text-xs text-slate-600 whitespace-nowrap">
                      {formatCustomerDate(customer.created_at)}
                    </td>

                    {/* Cột 5: Trạng thái */}
                    <td className="px-4 py-4 whitespace-nowrap">
                      <StatusBadge customer={customer} />
                    </td>

                    {/* Cột 6: Thao tác */}
                    <td className="px-4 py-4">
                      <div className="flex justify-end items-center gap-2">
                        {/* Button Chỉnh sửa */}
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openEditModal(customer)}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-slate-400 hover:bg-slate-50 transition"
                          >
                            <Pencil size={13} className="text-slate-500" />
                            <span>Chỉnh sửa</span>
                          </button>
                        )}

                        {/* Button Gói OTP & nhật ký */}
                        {otpPortal && (
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerId(customer.id)}
                            className="whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-slate-400 hover:bg-slate-50 transition"
                          >
                            Gói OTP & nhật ký
                          </button>
                        )}

                        {/* Duyệt / Từ chối / Tạm khóa / Mở lại */}
                        {canWrite && (
                          <>
                            {customer.approval_status === "PENDING" ? (
                              <>
                                <button
                                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                                  disabled={busy}
                                  onClick={() => updateCustomer(customer.id, "APPROVE")}
                                  type="button"
                                >
                                  <UserCheck size={14} />
                                  Duyệt
                                </button>
                                <button
                                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 transition"
                                  disabled={busy}
                                  onClick={() => updateCustomer(customer.id, "REJECT")}
                                  type="button"
                                >
                                  <UserX size={14} />
                                  Từ chối
                                </button>
                              </>
                            ) : customer.approval_status === "REJECTED" || !customer.is_active ? (
                              <button
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 transition"
                                disabled={busy}
                                onClick={() => updateCustomer(customer.id, "REACTIVATE")}
                                type="button"
                              >
                                <ShieldCheck size={14} />
                                Mở lại
                              </button>
                            ) : (
                              <button
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
                                disabled={busy}
                                onClick={() => updateCustomer(customer.id, "SUSPEND")}
                                type="button"
                              >
                                <Ban size={14} />
                                Tạm khóa
                              </button>
                            )}
                            {busy && <CheckCircle2 className="animate-pulse text-slate-400" size={16} />}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td className="px-4 py-12 text-center text-slate-500" colSpan={6}>
                    Không có người dùng phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer OTP Details Section */}
      {otpPortal && selectedCustomer && (
        <section id="customer-otp-details" className="scroll-mt-24 space-y-3 rounded-md border border-slate-300 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-bold text-ink">Gói OTP và nhật ký</h2>
              <div className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/80 px-2.5 py-1 text-xs shadow-2xs">
                {selectedCustomer.name?.trim() ? (
                  <span className="font-bold text-indigo-700">{selectedCustomer.name.trim()}</span>
                ) : (
                  <span className="italic text-slate-500">Chưa đặt tên</span>
                )}
                {(selectedCustomer.contact || selectedCustomer.email) && (
                  <>
                    <span className="text-indigo-300">·</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {selectedCustomer.contact || selectedCustomer.email}
                    </span>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCustomerId(null)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              Đóng chi tiết
            </button>
          </div>
          <AdminUserOtpDetails
            key={`${selectedCustomer.id}:${otpRevision}`}
            customer={selectedCustomer}
            canWrite={canWrite}
          />
        </section>
      )}

      {/* Edit Customer Modal Dialog */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-user-title"
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <Pencil size={15} />
                </div>
                <div>
                  <h2 id="edit-user-title" className="text-base font-bold text-ink">
                    Chỉnh sửa tài khoản
                  </h2>
                  <p className="text-xs text-slate-500">Cập nhật tên, liên hệ hoặc đổi mật khẩu cho khách.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 transition"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={saveEditCustomer} className="p-6 space-y-4">
              {editError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {editError}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Tên khách hàng
                </label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  placeholder="Nhập tên khách hàng (VD: Anh Nam, Chị Linh...)"
                  maxLength={100}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-slate-500 focus:ring-1 focus:ring-slate-400"
                />
                <p className="text-[11px] text-slate-400">Hiển thị ở cột &quot;Tên KH&quot; trong danh sách quản lý.</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Số điện thoại Zalo <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="090xxxxxxx"
                    maxLength={20}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm outline-none transition focus:border-slate-500 focus:ring-1 focus:ring-slate-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    placeholder="khach@example.com"
                    maxLength={120}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-slate-500 focus:ring-1 focus:ring-slate-400"
                  />
                </div>
              </div>

              <div className="space-y-1 pt-1 border-t border-slate-100">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Mật khẩu mới (tùy chọn)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={editForm.password}
                    onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                    placeholder="Để trống nếu không đổi (tối thiểu 12 ký tự)"
                    minLength={12}
                    maxLength={128}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white pl-3 pr-10 text-sm outline-none transition focus:border-slate-500 focus:ring-1 focus:ring-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  Chỉ nhập nếu bạn muốn đặt lại mật khẩu mới cho khách này.
                </p>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  disabled={savingEdit}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  {savingEdit ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Đang lưu…</span>
                    </>
                  ) : (
                    <span>Lưu thay đổi</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
