"use client";

import { Ban, CheckCircle2, Search, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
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
    <span className={cn(
      "inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold",
      label === "Đã duyệt" && "border-emerald-200 bg-emerald-50 text-emerald-700",
      label === "Chờ duyệt" && "border-amber-200 bg-amber-50 text-amber-700",
      label === "Đã từ chối" && "border-rose-200 bg-rose-50 text-rose-700",
      label === "Tạm khóa" && "border-slate-300 bg-slate-100 text-slate-700",
    )}>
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
  const selectedCustomer = customers.find(customer => customer.id === selectedCustomerId);

  useEffect(() => {
    if (selectedCustomerId) document.getElementById("customer-otp-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedCustomerId]);

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setCreating(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST", headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify(Object.fromEntries(values)),
      });
      const result = await response.json().catch(() => ({ message: "Không thể tạo tài khoản." }));
      if (!response.ok || !result.data) throw new Error(result.message || "Không thể tạo tài khoản.");
      const customer = result.data as AdminCustomer;
      setCustomers(current => [customer, ...current.filter(item => item.id !== customer.id)]);
      setFilter("ALL");
      setQuery("");
      form.reset();
      setShowCreate(false);
      setSelectedCustomerId(customer.id);
      setOtpRevision(value => value + 1);
      setNotice({ tone: "success", text: "Đã tạo và duyệt tài khoản. Khách có thể đăng nhập bằng SĐT; bạn cấp gói OTP cho khách ở bên dưới." });
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Không thể tạo tài khoản." });
    } finally { setCreating(false); }
  }

  const counts = useMemo(() => ({
    all: customers.length,
    pending: customers.filter((item) => item.approval_status === "PENDING").length,
    approved: customers.filter((item) => item.approval_status === "APPROVED" && item.is_active).length,
    suspended: customers.filter((item) => item.approval_status === "APPROVED" && !item.is_active).length,
    rejected: customers.filter((item) => item.approval_status === "REJECTED").length,
  }), [customers]);

  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("vi");
    return customers.filter((customer) => {
      const matchesFilter = filter === "ALL"
        || (filter === "SUSPENDED" && customer.approval_status === "APPROVED" && !customer.is_active)
        || (filter !== "SUSPENDED" && customer.approval_status === filter && (filter !== "APPROVED" || customer.is_active));
      const matchesQuery = !term || [customer.name, customer.email, customer.contact]
        .some((value) => value?.toLocaleLowerCase("vi").includes(term));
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
      setCustomers((current) => current.map((item) => item.id === customerId ? result.data as AdminCustomer : item));
      setOtpRevision(value => value + 1);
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
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase text-emerald-600">Quản trị hệ thống</p>
          <h1 className="mt-1 text-3xl font-bold text-ink">Người dùng</h1>
          <p className="mt-1 text-sm text-slate-500">Duyệt đăng ký và kiểm soát quyền truy cập của khách hàng.</p>
        </div>
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
          <input className="h-11 w-full rounded-md border border-slate-300 bg-white pl-10 pr-3 text-sm outline-none transition focus:border-slate-500" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm tên, email hoặc liên hệ" value={query} />
        </div>
      </div>

      {notice ? <div className={cn("rounded-md border px-4 py-3 text-sm font-semibold", notice.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700")}>{notice.text}</div> : null}

      {otpPortal && canWrite && <div className="space-y-3">
        <button type="button" onClick={() => setShowCreate(value => !value)} aria-expanded={showCreate} aria-controls="create-customer" className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white">
          {showCreate ? "Đóng tạo tài khoản" : "Tạo tài khoản"}
        </button>
        {showCreate && <form id="create-customer" onSubmit={createCustomer} className="space-y-4 rounded-md border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-ink">Tạo tài khoản bằng SĐT Zalo</h2>
          <p className="text-sm text-slate-500">Tài khoản do bạn tạo được duyệt ngay. Sau đó cấp acc và hạn sử dụng cho khách.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-sm">Tên khách<input name="name" autoComplete="off" required minLength={2} maxLength={100} className="h-11 w-full rounded-md border border-slate-300 px-3" /></label>
            <label className="space-y-1 text-sm">Số điện thoại Zalo<input name="phone" type="tel" autoComplete="off" required maxLength={20} className="h-11 w-full rounded-md border border-slate-300 px-3" /></label>
            <label className="space-y-1 text-sm">Mật khẩu ban đầu<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="h-11 w-full rounded-md border border-slate-300 px-3" placeholder="Tối thiểu 12 ký tự" /></label>
          </div>
          <button disabled={creating} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{creating ? "Đang tạo…" : "Tạo tài khoản cho khách"}</button>
        </form>}
      </div>}

      <div className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-3">
        {filters.map((item) => (
          <button className={cn("inline-flex min-w-max items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold", filter === item.value ? "border-ink bg-ink text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400")} key={item.value} onClick={() => setFilter(item.value)} type="button">
            {item.label}<span className={cn("rounded-full px-1.5 py-0.5 text-[11px]", filter === item.value ? "bg-white/15" : "bg-slate-100")}>{item.count}</span>
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Người dùng</th><th className="px-4 py-3">Liên hệ</th><th className="px-4 py-3">Ngày đăng ký</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
            <tbody>
              {visible.map((customer) => {
                const busy = busyId === customer.id;
                return (
                  <tr className="border-b border-slate-100 last:border-0" key={customer.id}>
                    <td className="px-4 py-4"><div className="font-semibold text-ink">{customer.name || "Chưa đặt tên"}</div><div className="mt-1 text-xs text-slate-500">{customer.email}</div></td>
                    <td className="px-4 py-4 text-slate-600">{otpPortal && normalizePhone(customer.contact || "") ? <a href={`https://zalo.me/${normalizePhone(customer.contact || "")}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{customer.contact}</a> : customer.contact || customer.email || "-"}</td>
                    <td className="px-4 py-4 text-slate-600">{formatCustomerDate(customer.created_at)}</td>
                    <td className="px-4 py-4"><StatusBadge customer={customer} /></td>
                    <td className="px-4 py-4"><div className="flex justify-end gap-2">
                      {otpPortal && <button type="button" onClick={() => setSelectedCustomerId(customer.id)} className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Gói OTP & nhật ký</button>}
                      {canWrite && <>
                      {customer.approval_status === "PENDING" ? <><button className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50" disabled={busy} onClick={() => updateCustomer(customer.id, "APPROVE")} type="button"><UserCheck size={15} />Duyệt</button><button className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50" disabled={busy} onClick={() => updateCustomer(customer.id, "REJECT")} type="button"><UserX size={15} />Từ chối</button></> : customer.approval_status === "REJECTED" || !customer.is_active ? <button className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50" disabled={busy} onClick={() => updateCustomer(customer.id, "REACTIVATE")} type="button"><ShieldCheck size={15} />Mở lại</button> : <button className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={busy} onClick={() => updateCustomer(customer.id, "SUSPEND")} type="button"><Ban size={15} />Tạm khóa</button>}
                      {busy ? <CheckCircle2 className="animate-pulse text-slate-400" size={17} /> : null}
                      </>}
                    </div></td>
                  </tr>
                );
              })}
              {visible.length === 0 ? <tr><td className="px-4 py-12 text-center text-slate-500" colSpan={5}>Không có người dùng phù hợp.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
      {otpPortal && selectedCustomer && <section id="customer-otp-details" className="scroll-mt-24 space-y-4 rounded-md border border-slate-300 bg-slate-50 p-4">
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold text-ink">Gói OTP và nhật ký</h2><p className="mt-1 text-sm text-slate-600">{selectedCustomer.name || "Chưa đặt tên"} · {selectedCustomer.contact || selectedCustomer.email}</p></div>
          <button type="button" onClick={() => setSelectedCustomerId(null)} className="rounded-md border bg-white px-3 py-2 text-sm">Đóng chi tiết</button>
        </div>
        <AdminUserOtpDetails key={`${selectedCustomer.id}:${otpRevision}`} customer={selectedCustomer} canWrite={canWrite} />
      </section>}
    </div>
  );
}
