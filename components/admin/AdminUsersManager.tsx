"use client";

import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Search,
  ShieldCheck,
  Table2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";
import type { AdminCustomer, CustomerApprovalStatus } from "@/types";
import { AdminUserOtpDetails } from "@/components/admin/AdminUserOtpDetails";
import { normalizePhone } from "@/lib/otp/portal-policy";

type UserAction = "APPROVE" | "REJECT" | "SUSPEND" | "REACTIVATE";
type Filter = "ALL" | CustomerApprovalStatus | "SUSPENDED";

const PAGE_SIZE = 25;

const statusLabels: Record<CustomerApprovalStatus, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
};

function displayStatus(customer: AdminCustomer) {
  if (customer.approval_status === "APPROVED" && !customer.is_active) return "Tạm khóa";
  return statusLabels[customer.approval_status];
}

function statusDotColor(customer: AdminCustomer) {
  const label = displayStatus(customer);
  if (label === "Đã duyệt") return "bg-emerald-500";
  if (label === "Chờ duyệt") return "bg-amber-500";
  if (label === "Đã từ chối") return "bg-rose-500";
  return "bg-slate-400";
}

function avatarTone(customer: AdminCustomer) {
  const label = displayStatus(customer);
  if (label === "Đã duyệt") return "bg-emerald-50 text-emerald-700 ring-emerald-200/80";
  if (label === "Chờ duyệt") return "bg-amber-50 text-amber-700 ring-amber-200/80";
  if (label === "Đã từ chối") return "bg-rose-50 text-rose-700 ring-rose-200/80";
  return "bg-slate-100 text-slate-600 ring-slate-200";
}

function StatusBadge({ customer }: { customer: AdminCustomer }) {
  const label = displayStatus(customer);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        label === "Đã duyệt" && "border-emerald-200 bg-emerald-50 text-emerald-700",
        label === "Chờ duyệt" && "border-amber-200 bg-amber-50 text-amber-700",
        label === "Đã từ chối" && "border-rose-200 bg-rose-50 text-rose-700",
        label === "Tạm khóa" && "border-slate-300 bg-slate-100 text-slate-700",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", statusDotColor(customer))} />
      {label}
    </span>
  );
}

function formatCustomerDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Không rõ"
    : new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

function customerDisplayName(customer: AdminCustomer) {
  const rawName = customer.name?.trim() ?? "";
  const phone = (customer.phone || customer.contact || "").trim();
  if (!rawName || (phone && rawName === phone)) return null;
  return rawName;
}

function customerInitial(customer: AdminCustomer) {
  const name = customerDisplayName(customer);
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    const lastWord = parts[parts.length - 1] ?? name;
    return (lastWord[0] ?? "K").toUpperCase();
  }
  const fallback = (customer.email || customer.phone || customer.contact || "K").trim();
  return (fallback[0] ?? "K").toUpperCase();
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
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimer = useRef<number | null>(null);
  const noticeTimer = useRef<number | null>(null);

  // Create customer modal state
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [showCreatePassword, setShowCreatePassword] = useState(false);

  // Selected customer for OTP Slide-over Drawer
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [otpRevision, setOtpRevision] = useState(0);

  // Edit customer modal state
  const [editingCustomer, setEditingCustomer] = useState<AdminCustomer | null>(null);
  const [editForm, setEditForm] = useState({ name: "", phone: "", email: "", password: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [showEditPassword, setShowEditPassword] = useState(false);

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId) ?? null;

  function showToast(tone: "success" | "error", text: string) {
    setNotice({ tone, text });
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4500);
  }

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  // Esc key closes topmost modal/drawer
  useEffect(() => {
    if (!editingCustomer && !showCreate && !selectedCustomerId) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (editingCustomer && !savingEdit) {
        setEditingCustomer(null);
      } else if (showCreate && !creating) {
        setShowCreate(false);
      } else if (selectedCustomerId) {
        // Don't close drawer if a nested native <dialog> is open
        if (document.querySelector("dialog[open]")) return;
        setSelectedCustomerId(null);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [editingCustomer, savingEdit, showCreate, creating, selectedCustomerId]);

  async function copyContact(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast("error", "Không thể sao chép vào clipboard.");
    }
  }

  function openEditModal(customer: AdminCustomer) {
    setEditingCustomer(customer);
    setEditForm({
      name: customerDisplayName(customer) ?? "",
      phone: customer.phone || customer.contact || "",
      email: customer.email ?? "",
      password: "",
    });
    setEditError(null);
    setShowEditPassword(false);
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
      showToast("success", `Đã cập nhật tài khoản "${updated.name || updated.contact}".`);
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
    setCreateError(null);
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
      setPage(1);
      form.reset();
      setShowCreate(false);
      setSelectedCustomerId(customer.id);
      setOtpRevision((value) => value + 1);
      showToast("success", "Đã tạo và duyệt tài khoản. Bạn có thể cấp gói OTP ngay bên cạnh.");
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Không thể tạo tài khoản.");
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

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return visible.slice(start, start + PAGE_SIZE);
  }, [visible, safePage]);

  const firstIndex = visible.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const lastIndex = Math.min(visible.length, safePage * PAGE_SIZE);

  async function updateCustomer(customerId: string, action: UserAction) {
    setBusyId(customerId);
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
      const actionText: Record<UserAction, string> = {
        APPROVE: "Đã duyệt tài khoản khách hàng.",
        REJECT: "Đã từ chối tài khoản khách hàng.",
        SUSPEND: "Đã tạm khóa tài khoản khách hàng.",
        REACTIVATE: "Đã mở lại tài khoản khách hàng.",
      };
      showToast("success", actionText[action]);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Không thể cập nhật tài khoản.");
    } finally {
      setBusyId(null);
    }
  }

  function applyFilter(next: Filter) {
    setFilter(next);
    setPage(1);
  }

  const filters: Array<{ value: Filter; label: string; count: number; dot?: string }> = [
    { value: "ALL", label: "Tất cả", count: counts.all },
    { value: "PENDING", label: "Chờ duyệt", count: counts.pending, dot: "bg-amber-500" },
    { value: "APPROVED", label: "Hoạt động", count: counts.approved, dot: "bg-emerald-500" },
    { value: "SUSPENDED", label: "Tạm khóa", count: counts.suspended, dot: "bg-slate-400" },
    { value: "REJECTED", label: "Từ chối", count: counts.rejected, dot: "bg-rose-500" },
  ];

  const selectedContact = selectedCustomer ? (selectedCustomer.phone || selectedCustomer.contact || "") : "";
  const selectedNormalizedPhone = normalizePhone(selectedContact);

  return (
    <div className="space-y-4">
      {/* Floating Toast Notification */}
      {notice && (
        <div
          role="status"
          className={cn(
            "fixed right-5 top-5 z-[150] flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold shadow-xl",
            notice.tone === "success"
              ? "border-emerald-200 bg-emerald-600 text-white"
              : "border-rose-200 bg-rose-600 text-white",
          )}
        >
          {notice.tone === "success" ? <CheckCircle2 size={17} className="shrink-0" /> : <AlertCircle size={17} className="shrink-0" />}
          <span className="flex-1">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Đóng thông báo"
            className="rounded-md p-0.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Compact KPI Stat Cards (Clickable Quick Filters) */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => applyFilter("ALL")}
          className={cn(
            "flex items-center justify-between rounded-xl border bg-white p-3.5 text-left transition cursor-pointer",
            filter === "ALL"
              ? "border-slate-400 ring-2 ring-slate-900/10 shadow-sm"
              : "border-slate-200 hover:border-slate-300",
          )}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Tổng khách hàng</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{counts.all}</p>
          </div>
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-600">
            <Users size={19} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => applyFilter("PENDING")}
          className={cn(
            "flex items-center justify-between rounded-xl border bg-white p-3.5 text-left transition cursor-pointer",
            filter === "PENDING"
              ? "border-amber-400 ring-2 ring-amber-400/20 shadow-sm"
              : counts.pending > 0
                ? "border-amber-200 bg-amber-50/35 hover:border-amber-300"
                : "border-slate-200 hover:border-slate-300",
          )}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">Chờ duyệt</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">{counts.pending}</p>
          </div>
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70">
            <Clock size={19} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => applyFilter("APPROVED")}
          className={cn(
            "flex items-center justify-between rounded-xl border bg-white p-3.5 text-left transition cursor-pointer",
            filter === "APPROVED"
              ? "border-emerald-400 ring-2 ring-emerald-500/20 shadow-sm"
              : "border-slate-200 hover:border-slate-300",
          )}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Đang hoạt động</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">{counts.approved}</p>
          </div>
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
            <UserCheck size={19} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => applyFilter(counts.suspended > 0 ? "SUSPENDED" : "REJECTED")}
          className={cn(
            "flex items-center justify-between rounded-xl border bg-white p-3.5 text-left transition cursor-pointer",
            filter === "SUSPENDED" || filter === "REJECTED"
              ? "border-rose-300 ring-2 ring-rose-500/15 shadow-sm"
              : "border-slate-200 hover:border-slate-300",
          )}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Khóa / Từ chối</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-700">{counts.suspended + counts.rejected}</p>
          </div>
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-500">
            <Ban size={19} />
          </span>
        </button>
      </section>

      {/* Main Unified Workspace Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {/* Toolbar Row 1: Filter Tabs + Action Buttons */}
        <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-slate-50/70 p-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-slate-100/80 p-1">
            {filters.map((item) => {
              const active = filter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => applyFilter(item.value)}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition whitespace-nowrap cursor-pointer",
                    active
                      ? "bg-white text-ink shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:bg-white/60 hover:text-ink",
                  )}
                >
                  {item.dot ? <span className={cn("h-1.5 w-1.5 rounded-full", item.dot)} /> : null}
                  <span>{item.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                      active ? "bg-slate-100 text-slate-700" : "bg-slate-200/70 text-slate-500",
                    )}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Link
                href="/admin/otp"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100"
              >
                <Table2 size={14} aria-hidden="true" />
                <span>Bảng Sheet OTP</span>
              </Link>
            )}
            {otpPortal && canWrite && (
              <button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setShowCreatePassword(false);
                  setShowCreate(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 cursor-pointer"
              >
                <UserPlus size={15} />
                <span>Tạo tài khoản</span>
              </button>
            )}
          </div>
        </div>

        {/* Toolbar Row 2: Search & Count */}
        <div className="flex flex-col gap-2 border-b border-slate-100 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-sm text-ink outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên, email hoặc liên hệ"
              value={query}
            />
            {query ? (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => {
                  setQuery("");
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>
              Hiển thị <strong className="font-semibold text-ink tabular-nums">{firstIndex}-{lastIndex}</strong> /{" "}
              <strong className="font-semibold text-ink tabular-nums">{visible.length}</strong> khách
            </span>
            {(filter !== "ALL" || query) && (
              <button
                type="button"
                onClick={() => {
                  setFilter("ALL");
                  setQuery("");
                  setPage(1);
                }}
                className="rounded-md px-2 py-1 font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer"
              >
                Đặt lại lọc
              </button>
            )}
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Khách hàng</th>
                <th className="px-4 py-2.5">SĐT Zalo</th>
                <th className="px-4 py-2.5">Ngày đăng ký</th>
                <th className="px-4 py-2.5">Trạng thái</th>
                <th className="px-4 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.map((customer) => {
                const busy = busyId === customer.id;
                const displayName = customerDisplayName(customer);
                const contactNumber = (customer.phone || customer.contact || "").trim();
                const normalizedContact = normalizePhone(contactNumber);
                const secondaryEmail = customer.email && customer.email !== contactNumber ? customer.email : null;
                const isSelected = selectedCustomerId === customer.id;
                const copyId = `phone-${customer.id}`;

                return (
                  <tr
                    key={customer.id}
                    className={cn(
                      "group transition-colors",
                      isSelected ? "bg-emerald-50/50" : "hover:bg-slate-50/70",
                    )}
                  >
                    {/* Col 1: Customer Identity */}
                    <td className="px-4 py-3 align-middle">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={cn(
                            "grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ring-1 select-none",
                            avatarTone(customer),
                          )}
                        >
                          {customerInitial(customer)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-semibold text-ink">
                              {displayName ?? (
                                <span className="font-mono text-slate-700">{contactNumber || secondaryEmail || "Chưa đặt tên"}</span>
                              )}
                            </span>
                            {!displayName && (
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                Chưa đặt tên
                              </span>
                            )}
                          </div>
                          {secondaryEmail ? (
                            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">{secondaryEmail}</p>
                          ) : null}
                        </div>
                      </div>
                    </td>

                    {/* Col 2: Zalo Phone + Copy */}
                    <td className="px-4 py-3 align-middle">
                      {contactNumber ? (
                        <div className="inline-flex items-center gap-1.5">
                          {otpPortal && normalizedContact ? (
                            <a
                              href={`https://zalo.me/${normalizedContact}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Mở chat Zalo với khách"
                              className="inline-flex items-center gap-1 rounded-md border border-blue-200/80 bg-blue-50/60 px-2 py-1 font-mono text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                            >
                              <span>{contactNumber}</span>
                              <ExternalLink size={11} className="opacity-70" />
                            </a>
                          ) : (
                            <span className="font-mono text-xs font-medium text-slate-700">{contactNumber}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyContact(copyId, contactNumber)}
                            aria-label={`Sao chép SĐT ${contactNumber}`}
                            title="Sao chép SĐT"
                            className="grid h-7 w-7 place-items-center rounded-md text-slate-400 opacity-70 transition hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100 cursor-pointer"
                          >
                            {copiedKey === copyId ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>

                    {/* Col 3: Registered Date */}
                    <td className="px-4 py-3 align-middle text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatCustomerDate(customer.created_at)}
                    </td>

                    {/* Col 4: Status */}
                    <td className="px-4 py-3 align-middle whitespace-nowrap">
                      <StatusBadge customer={customer} />
                    </td>

                    {/* Col 5: Actions */}
                    <td className="px-4 py-3 align-middle">
                      <div className="flex items-center justify-end gap-1.5">
                        {otpPortal && (
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerId(isSelected ? null : customer.id)}
                            className={cn(
                              "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer",
                              isSelected
                                ? "border-emerald-500 bg-emerald-600 text-white shadow-xs"
                                : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700",
                            )}
                          >
                            <KeyRound size={13} />
                            <span>Gói OTP & nhật ký</span>
                          </button>
                        )}

                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openEditModal(customer)}
                            title="Chỉnh sửa thông tin"
                            aria-label="Chỉnh sửa"
                            className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-ink cursor-pointer"
                          >
                            <Pencil size={14} />
                          </button>
                        )}

                        {canWrite && (
                          <>
                            {customer.approval_status === "PENDING" ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => updateCustomer(customer.id, "APPROVE")}
                                  className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                >
                                  <UserCheck size={13} />
                                  <span>Duyệt</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => updateCustomer(customer.id, "REJECT")}
                                  title="Từ chối tài khoản"
                                  aria-label="Từ chối"
                                  className="grid h-8 w-8 place-items-center rounded-lg border border-rose-200 bg-white text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                                >
                                  <UserX size={14} />
                                </button>
                              </>
                            ) : customer.approval_status === "REJECTED" || !customer.is_active ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => updateCustomer(customer.id, "REACTIVATE")}
                                className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                              >
                                <ShieldCheck size={13} />
                                <span>Mở lại</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => updateCustomer(customer.id, "SUSPEND")}
                                title="Tạm khóa tài khoản"
                                aria-label="Tạm khóa"
                                className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                              >
                                <Ban size={14} />
                              </button>
                            )}
                            {busy && <Loader2 size={14} className="animate-spin text-slate-400" />}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {paginated.length === 0 && (
                <tr>
                  <td className="px-4 py-14 text-center text-sm text-slate-500" colSpan={5}>
                    <div className="mx-auto flex max-w-xs flex-col items-center gap-2">
                      <span className="grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-400">
                        <Users size={20} />
                      </span>
                      <p className="font-semibold text-slate-700">Không có người dùng phù hợp</p>
                      <p className="text-xs text-slate-500">Thử đổi bộ lọc trạng thái hoặc từ khóa tìm kiếm.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="divide-y divide-slate-100 md:hidden">
          {paginated.map((customer) => {
            const busy = busyId === customer.id;
            const displayName = customerDisplayName(customer);
            const contactNumber = (customer.phone || customer.contact || "").trim();
            const normalizedContact = normalizePhone(contactNumber);
            const isSelected = selectedCustomerId === customer.id;

            return (
              <div key={customer.id} className={cn("space-y-3 p-3.5", isSelected && "bg-emerald-50/40")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold ring-1", avatarTone(customer))}>
                      {customerInitial(customer)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {displayName ?? contactNumber ?? customer.email ?? "Chưa đặt tên"}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {contactNumber && (
                          otpPortal && normalizedContact ? (
                            <a
                              href={`https://zalo.me/${normalizedContact}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono font-medium text-blue-600 underline"
                            >
                              {contactNumber}
                            </a>
                          ) : (
                            <span className="font-mono">{contactNumber}</span>
                          )
                        )}
                        <span>·</span>
                        <span className="tabular-nums">{formatCustomerDate(customer.created_at)}</span>
                      </div>
                    </div>
                  </div>
                  <StatusBadge customer={customer} />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {otpPortal && (
                    <button
                      type="button"
                      onClick={() => setSelectedCustomerId(customer.id)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800"
                    >
                      <KeyRound size={13} />
                      <span>Gói OTP & nhật ký</span>
                    </button>
                  )}
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => openEditModal(customer)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
                    >
                      <Pencil size={13} />
                      <span>Sửa</span>
                    </button>
                  )}
                  {canWrite && (
                    customer.approval_status === "PENDING" ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateCustomer(customer.id, "APPROVE")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          <UserCheck size={13} /> Duyệt
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateCustomer(customer.id, "REJECT")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2.5 text-xs font-semibold text-rose-700 disabled:opacity-50"
                        >
                          <UserX size={13} /> Từ chối
                        </button>
                      </>
                    ) : customer.approval_status === "REJECTED" || !customer.is_active ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateCustomer(customer.id, "REACTIVATE")}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 px-2.5 text-xs font-semibold text-emerald-700 disabled:opacity-50"
                      >
                        <ShieldCheck size={13} /> Mở lại
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateCustomer(customer.id, "SUSPEND")}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 disabled:opacity-50"
                      >
                        <Ban size={13} /> Khóa
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}

          {paginated.length === 0 && (
            <div className="px-4 py-12 text-center text-sm text-slate-500">Không có người dùng phù hợp.</div>
          )}
        </div>

        {/* Pagination Footer */}
        {visible.length > PAGE_SIZE && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-500">
            <span>
              Trang <strong className="font-semibold text-ink">{safePage}</strong> / {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft size={14} /> Trước
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Sau <ChevronRight size={14} />
              </button>
            </div>
          </footer>
        )}
      </section>

      {/* Slide-over Drawer for Customer OTP Grants & Logs */}
      {otpPortal && selectedCustomer && (
        <div className="fixed inset-0 z-[100] flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Đóng bảng chi tiết gói OTP"
            onClick={() => setSelectedCustomerId(null)}
            className="flex-1 cursor-default"
          />
          <section
            id="customer-otp-details"
            role="dialog"
            aria-modal="true"
            aria-label="Gói OTP và nhật ký"
            className="relative flex h-full w-full max-w-3xl flex-col border-l border-slate-200 bg-white shadow-2xl"
          >
            {/* Sticky Drawer Header */}
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold ring-1",
                    avatarTone(selectedCustomer),
                  )}
                >
                  {customerInitial(selectedCustomer)}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold text-ink">
                      {customerDisplayName(selectedCustomer) ?? "Khách hàng"}
                    </h2>
                    <StatusBadge customer={selectedCustomer} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    {selectedContact && (
                      selectedNormalizedPhone ? (
                        <a
                          href={`https://zalo.me/${selectedNormalizedPhone}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono font-semibold text-blue-600 hover:underline"
                        >
                          <span>{selectedContact}</span>
                          <ExternalLink size={11} />
                        </a>
                      ) : (
                        <span className="font-mono font-semibold text-emerald-700">{selectedContact}</span>
                      )
                    )}
                    {selectedCustomer.email && selectedCustomer.email !== selectedContact && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="truncate font-mono text-slate-500">{selectedCustomer.email}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedCustomer)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil size={13} />
                    <span className="hidden sm:inline">Sửa KH</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  aria-label="Đóng chi tiết"
                  className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-ink cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </header>

            {/* Scrollable Drawer Content */}
            <div className="flex-1 overflow-y-auto p-5">
              <AdminUserOtpDetails
                key={`${selectedCustomer.id}:${otpRevision}`}
                customer={selectedCustomer}
                canWrite={canWrite}
              />
            </div>
          </section>
        </div>
      )}

      {/* Create Customer Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Đóng hộp thoại tạo tài khoản"
            disabled={creating}
            onClick={() => setShowCreate(false)}
            className="fixed inset-0 cursor-default"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-user-title"
            className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                  <UserPlus size={17} />
                </div>
                <div>
                  <h2 id="create-user-title" className="text-base font-bold text-ink">
                    Tạo tài khoản khách hàng
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tài khoản tạo tại đây được duyệt ngay và mở sẵn bảng cấp gói OTP.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <form id="create-customer" onSubmit={createCustomer} className="space-y-4 p-6">
              {createError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {createError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Tên khách hàng <span className="font-normal normal-case text-slate-400">(tùy chọn)</span>
                </label>
                <input
                  name="name"
                  type="text"
                  maxLength={100}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  placeholder="VD: Anh Nam, Chị Linh..."
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Số điện thoại Zalo <span className="text-rose-500">*</span>
                </label>
                <input
                  name="phone"
                  type="tel"
                  autoComplete="off"
                  required
                  maxLength={20}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  placeholder="VD: 0901234567"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Mật khẩu ban đầu <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    name="password"
                    type={showCreatePassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                    placeholder="Tối thiểu 12 ký tự"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showCreatePassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showCreatePassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {creating ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Đang tạo…</span>
                    </>
                  ) : (
                    <span>Tạo tài khoản</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Customer Modal Dialog */}
      {editingCustomer && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Đóng hộp thoại chỉnh sửa"
            disabled={savingEdit}
            onClick={() => setEditingCustomer(null)}
            className="fixed inset-0 cursor-default"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-user-title"
            className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Pencil size={16} />
                </div>
                <div>
                  <h2 id="edit-user-title" className="text-base font-bold text-ink">
                    Chỉnh sửa tài khoản
                  </h2>
                  <p className="text-xs text-slate-500">Cập nhật tên, liên hệ hoặc đặt lại mật khẩu cho khách.</p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingCustomer(null)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={saveEditCustomer} className="space-y-4 p-6">
              {editError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {editError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Tên khách hàng
                </label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  placeholder="VD: Anh Nam, Chị Linh..."
                  maxLength={100}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Số điện thoại Zalo <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="090xxxxxxx"
                    maxLength={20}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    placeholder="khach@example.com"
                    maxLength={120}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Mật khẩu mới <span className="font-normal normal-case text-slate-400">(tùy chọn)</span>
                </label>
                <div className="relative">
                  <input
                    type={showEditPassword ? "text" : "password"}
                    value={editForm.password}
                    onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                    placeholder="Để trống nếu không đổi (tối thiểu 12 ký tự)"
                    minLength={12}
                    maxLength={128}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showEditPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showEditPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  disabled={savingEdit}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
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
