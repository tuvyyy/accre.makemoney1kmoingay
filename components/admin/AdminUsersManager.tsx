"use client";

import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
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
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";
import type { AdminCustomer, AdminCustomerOtpGrantSummary, CustomerApprovalStatus } from "@/types";
import type { PortalGrant } from "@/types/otp-portal";
import { AdminUserOtpDetails } from "@/components/admin/AdminUserOtpDetails";
import { normalizePhone } from "@/lib/otp/portal-policy";

type UserAction = "APPROVE" | "REJECT" | "SUSPEND" | "REACTIVATE";
type Filter = "ALL" | "PENDING" | "HAS_GRANT" | "EXPIRING" | "NO_GRANT" | "INACTIVE";
type GrantSummaryState = "ACTIVE" | "EXPIRING" | "EXPIRED" | "NONE";

const PAGE_SIZE = 25;
const THREE_DAYS_MS = 3 * 86_400_000;

const statusLabels: Record<CustomerApprovalStatus, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Hoạt động",
  REJECTED: "Từ chối",
};

function displayStatus(customer: AdminCustomer) {
  if (customer.approval_status === "APPROVED" && !customer.is_active) return "Tạm khóa";
  return statusLabels[customer.approval_status];
}

function statusDotColor(customer: AdminCustomer) {
  const label = displayStatus(customer);
  if (label === "Hoạt động") return "bg-emerald-500";
  if (label === "Chờ duyệt") return "bg-amber-500";
  if (label === "Từ chối") return "bg-rose-500";
  return "bg-slate-400";
}

function avatarTone(customer: AdminCustomer) {
  const label = displayStatus(customer);
  if (label === "Hoạt động") return "bg-emerald-50 text-emerald-700 ring-emerald-200/80";
  if (label === "Chờ duyệt") return "bg-amber-50 text-amber-700 ring-amber-200/80";
  if (label === "Từ chối") return "bg-rose-50 text-rose-700 ring-rose-200/80";
  return "bg-slate-100 text-slate-600 ring-slate-200";
}

function StatusBadge({ customer }: { customer: AdminCustomer }) {
  const label = displayStatus(customer);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        label === "Hoạt động" && "border-emerald-200 bg-emerald-50 text-emerald-700",
        label === "Chờ duyệt" && "border-amber-200 bg-amber-50 text-amber-700",
        label === "Từ chối" && "border-rose-200 bg-rose-50 text-rose-700",
        label === "Tạm khóa" && "border-slate-300 bg-slate-100 text-slate-600",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", statusDotColor(customer))} />
      {label}
    </span>
  );
}

function formatShortDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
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

function summarizeGrants(grants: AdminCustomerOtpGrantSummary[] | undefined, now: number): {
  state: GrantSummaryState;
  primary: AdminCustomerOtpGrantSummary | null;
  extraCount: number;
  timeLabel: string;
} {
  const activeList = (grants ?? []).filter((g) => g.status === "ACTIVE");
  if (activeList.length === 0) {
    return { state: "NONE", primary: null, extraCount: 0, timeLabel: "Chưa có gói" };
  }

  // Pick the best usable grant first, otherwise the most recently expired one
  const usable = activeList.filter(
    (g) => g.account_status === "ACTIVE" && Date.parse(g.expires_at) > now,
  );
  const primary = usable[0] ?? activeList[0];
  const extraCount = Math.max(0, activeList.length - 1);
  const remainingMs = Date.parse(primary.expires_at) - now;

  if (primary.account_status !== "ACTIVE") {
    return { state: "EXPIRED", primary, extraCount, timeLabel: "Acc dừng" };
  }
  if (remainingMs <= 0) {
    return { state: "EXPIRED", primary, extraCount, timeLabel: "Hết hạn" };
  }
  const days = Math.max(1, Math.ceil(remainingMs / 86_400_000));
  if (remainingMs <= THREE_DAYS_MS) {
    return { state: "EXPIRING", primary, extraCount, timeLabel: `Còn ${days} ngày` };
  }
  return { state: "ACTIVE", primary, extraCount, timeLabel: `Còn ${days} ngày` };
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
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const noticeTimer = useRef<number | null>(null);

  // Create customer modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [showCreatePassword, setShowCreatePassword] = useState(false);

  // Selected customer detail drawer
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [otpRevision, setOtpRevision] = useState(0);

  // Edit customer modal
  const [editingCustomer, setEditingCustomer] = useState<AdminCustomer | null>(null);
  const [editForm, setEditForm] = useState({ name: "", phone: "", email: "", password: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [showEditPassword, setShowEditPassword] = useState(false);

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId) ?? null;
  const anyOverlayOpen = Boolean(selectedCustomer || showCreate || editingCustomer);

  function showToast(tone: "success" | "error", text: string) {
    setNotice({ tone, text });
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4000);
  }

  const syncCustomerGrants = useCallback((customerId: string, grants: PortalGrant[]) => {
    const activeSummary: AdminCustomerOtpGrantSummary[] = grants
      .filter((g) => g.status === "ACTIVE")
      .map((g) => ({
        id: g.id,
        email: g.email,
        label: g.label,
        status: g.status,
        account_status: g.account_status,
        assigned_at: g.assigned_at,
        expires_at: g.expires_at,
      }));
    setCustomers((current) =>
      current.map((item) => (item.id === customerId ? { ...item, otp_grants: activeSummary } : item)),
    );
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!anyOverlayOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [anyOverlayOpen]);

  useEffect(() => {
    if (!anyOverlayOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (editingCustomer && !savingEdit) {
        setEditingCustomer(null);
      } else if (showCreate && !creating) {
        setShowCreate(false);
      } else if (selectedCustomerId) {
        if (document.querySelector("dialog[open]")) return;
        setSelectedCustomerId(null);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [anyOverlayOpen, editingCustomer, savingEdit, showCreate, creating, selectedCustomerId]);

  async function copyContact(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedPhone(true);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      showToast("error", "Không thể sao chép SĐT.");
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
      setCustomers((current) =>
        current.map((item) =>
          item.id === updated.id ? { ...updated, otp_grants: item.otp_grants } : item,
        ),
      );
      setEditingCustomer(null);
      showToast("success", "Đã lưu thông tin khách hàng.");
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
      const customer: AdminCustomer = { ...(result.data as AdminCustomer), otp_grants: [] };
      setCustomers((current) => [customer, ...current.filter((item) => item.id !== customer.id)]);
      setFilter("ALL");
      setQuery("");
      setPage(1);
      form.reset();
      setShowCreate(false);
      setSelectedCustomerId(customer.id);
      setOtpRevision((value) => value + 1);
      showToast("success", "Đã tạo tài khoản. Chọn acc để cấp gói ngay.");
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Không thể tạo tài khoản.");
    } finally {
      setCreating(false);
    }
  }

  const customerSummaries = useMemo(() => {
    const map = new Map<string, ReturnType<typeof summarizeGrants>>();
    for (const c of customers) {
      map.set(c.id, summarizeGrants(c.otp_grants, now));
    }
    return map;
  }, [customers, now]);

  const counts = useMemo(() => {
    let pending = 0;
    let hasGrant = 0;
    let expiring = 0;
    let noGrant = 0;
    let inactive = 0;
    for (const item of customers) {
      if (item.approval_status === "PENDING") pending += 1;
      if (item.approval_status === "REJECTED" || (item.approval_status === "APPROVED" && !item.is_active)) {
        inactive += 1;
      }
      const summary = customerSummaries.get(item.id);
      if (summary?.state === "ACTIVE" || summary?.state === "EXPIRING") hasGrant += 1;
      if (summary?.state === "EXPIRING" || summary?.state === "EXPIRED") expiring += 1;
      if (summary?.state === "NONE" && item.approval_status === "APPROVED" && item.is_active) noGrant += 1;
    }
    return { all: customers.length, pending, hasGrant, expiring, noGrant, inactive };
  }, [customers, customerSummaries]);

  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("vi");
    return customers.filter((customer) => {
      const summary = customerSummaries.get(customer.id);
      const isInactive =
        customer.approval_status === "REJECTED" ||
        (customer.approval_status === "APPROVED" && !customer.is_active);
      const matchesFilter =
        filter === "ALL" ||
        (filter === "PENDING" && customer.approval_status === "PENDING") ||
        (filter === "HAS_GRANT" && (summary?.state === "ACTIVE" || summary?.state === "EXPIRING")) ||
        (filter === "EXPIRING" && (summary?.state === "EXPIRING" || summary?.state === "EXPIRED")) ||
        (filter === "NO_GRANT" && summary?.state === "NONE" && !isInactive && customer.approval_status === "APPROVED") ||
        (filter === "INACTIVE" && isInactive);

      const grantEmails = (customer.otp_grants ?? []).map((g) => g.email);
      const matchesQuery =
        !term ||
        [customer.name, customer.email, customer.contact, customer.phone, ...grantEmails].some((value) =>
          value?.toLocaleLowerCase("vi").includes(term),
        );
      return matchesFilter && matchesQuery;
    });
  }, [customers, customerSummaries, filter, query]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return visible.slice(start, start + PAGE_SIZE);
  }, [visible, safePage]);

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
      const updated = result.data as AdminCustomer;
      setCustomers((current) =>
        current.map((item) =>
          item.id === customerId ? { ...updated, otp_grants: item.otp_grants } : item,
        ),
      );
      setOtpRevision((value) => value + 1);
      const actionText: Record<UserAction, string> = {
        APPROVE: "Đã duyệt tài khoản.",
        REJECT: "Đã từ chối tài khoản.",
        SUSPEND: "Đã tạm khóa tài khoản.",
        REACTIVATE: "Đã mở lại tài khoản.",
      };
      showToast("success", actionText[action]);
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Không thể cập nhật tài khoản.");
    } finally {
      setBusyId(null);
    }
  }

  const filters: Array<{ value: Filter; label: string; count: number; dot?: string; urgent?: boolean }> = [
    { value: "ALL", label: "Tất cả", count: counts.all },
    ...(counts.pending > 0
      ? [{ value: "PENDING" as const, label: "Chờ duyệt", count: counts.pending, dot: "bg-amber-500", urgent: true }]
      : []),
    ...(otpPortal
      ? [
          { value: "HAS_GRANT" as const, label: "Đang có gói", count: counts.hasGrant, dot: "bg-emerald-500" },
          { value: "EXPIRING" as const, label: "Sắp hết / Hết hạn", count: counts.expiring, dot: "bg-rose-500", urgent: counts.expiring > 0 },
          { value: "NO_GRANT" as const, label: "Chưa có gói", count: counts.noGrant, dot: "bg-slate-400" },
        ]
      : []),
    ...(counts.inactive > 0
      ? [{ value: "INACTIVE" as const, label: "Khóa / Từ chối", count: counts.inactive, dot: "bg-slate-400" }]
      : []),
  ];

  const selectedContact = selectedCustomer ? (selectedCustomer.phone || selectedCustomer.contact || "").trim() : "";
  const selectedNormalizedPhone = normalizePhone(selectedContact);
  const selectedBusy = selectedCustomer ? busyId === selectedCustomer.id : false;
  const selectedHasNoGrants = selectedCustomer ? (selectedCustomer.otp_grants?.length ?? 0) === 0 : false;

  return (
    <div className="space-y-3">
      {/* Floating Toast */}
      {notice && (
        <div
          role="status"
          className={cn(
            "fixed inset-x-3 bottom-4 z-[160] flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold shadow-2xl sm:inset-x-auto sm:bottom-auto sm:right-5 sm:top-5 sm:max-w-sm",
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
            className="rounded-md p-1 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Single Minimalist Workspace Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* Clean Top Controls */}
        <div className="space-y-2.5 border-b border-slate-200/80 p-3 sm:p-4">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                className="h-11 sm:h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-9 text-base sm:text-sm text-ink outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/15"
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Tìm tên, SĐT hoặc email acc..."
                value={query}
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => {
                    setQuery("");
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>

            {canWrite && (
              <Link
                href="/admin/otp"
                title="Mở bảng Sheet OTP"
                className="inline-flex h-11 sm:h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Table2 size={16} className="text-emerald-600" aria-hidden="true" />
                <span className="hidden sm:inline">Sheet OTP</span>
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
                className="inline-flex h-11 sm:h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-ink px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98] cursor-pointer"
              >
                <UserPlus size={16} />
                <span>Tạo</span>
              </button>
            )}
          </div>

          {/* Single-line Scrollable Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filters.map((item) => {
              const active = filter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => {
                    setFilter(item.value);
                    setPage(1);
                  }}
                  className={cn(
                    "inline-flex h-9 sm:h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition whitespace-nowrap cursor-pointer",
                    active
                      ? "border-ink bg-ink text-white"
                      : item.urgent
                        ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-ink",
                  )}
                >
                  {item.dot && !active ? <span className={cn("h-1.5 w-1.5 rounded-full", item.dot)} /> : null}
                  <span>{item.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none",
                      active
                        ? "bg-white/20 text-white"
                        : item.urgent
                          ? "bg-amber-200/80 text-[#2c1a03]"
                          : "bg-slate-100 text-slate-500",
                    )}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Unified Customer List — Instant Package Visibility + Tap Anywhere */}
        {paginated.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {paginated.map((customer) => {
              const busy = busyId === customer.id;
              const displayName = customerDisplayName(customer);
              const contactNumber = (customer.phone || customer.contact || "").trim();
              const isSelected = selectedCustomerId === customer.id;
              const primaryLabel = displayName || contactNumber || customer.email || "Chưa đặt tên";
              const subText = displayName ? contactNumber : "";
              const isNormalActive = customer.approval_status === "APPROVED" && customer.is_active;
              const grantInfo = customerSummaries.get(customer.id) ?? summarizeGrants(customer.otp_grants, now);

              return (
                <div
                  key={customer.id}
                  onClick={() => setSelectedCustomerId(customer.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedCustomerId(customer.id);
                    }
                  }}
                  className={cn(
                    "group flex items-center gap-3 px-3.5 py-3 sm:px-4 transition-colors cursor-pointer select-none",
                    isSelected ? "bg-emerald-50/60" : "hover:bg-slate-50/80 active:bg-slate-100/70",
                  )}
                >
                  {/* Avatar with Live Status Dot */}
                  <div className="relative shrink-0">
                    <span
                      className={cn(
                        "grid h-10 w-10 place-items-center rounded-full text-sm font-bold ring-1",
                        avatarTone(customer),
                      )}
                    >
                      {customerInitial(customer)}
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white",
                        statusDotColor(customer),
                      )}
                    />
                  </div>

                  {/* Center Info: Name/Phone + Instant OTP Package Pill */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={cn(
                          "truncate text-[14px] font-semibold text-ink",
                          !displayName && "font-mono",
                        )}
                      >
                        {primaryLabel}
                      </span>
                      {subText ? (
                        <span className="font-mono text-xs text-slate-500">{subText}</span>
                      ) : null}
                      {!isNormalActive && <StatusBadge customer={customer} />}
                    </div>

                    {/* Instant Package Status Row (Visible Right Outside!) */}
                    {otpPortal && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {grantInfo.primary ? (
                          <span
                            className={cn(
                              "inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-semibold",
                              grantInfo.state === "ACTIVE" && "border-emerald-200 bg-emerald-50 text-emerald-800",
                              grantInfo.state === "EXPIRING" && "border-amber-200 bg-amber-50 text-amber-800",
                              grantInfo.state === "EXPIRED" && "border-rose-200 bg-rose-50 text-rose-700",
                            )}
                          >
                            {grantInfo.state === "ACTIVE" ? (
                              <KeyRound size={11} className="shrink-0" />
                            ) : (
                              <AlertTriangle size={11} className="shrink-0" />
                            )}
                            <span className="truncate max-w-[170px] sm:max-w-[260px] font-mono">
                              {grantInfo.primary.email}
                            </span>
                            <span className="opacity-50">·</span>
                            <span className="shrink-0">{grantInfo.timeLabel}</span>
                            {grantInfo.extraCount > 0 && (
                              <span className="shrink-0 rounded bg-black/10 px-1 text-[10px] font-bold">
                                +{grantInfo.extraCount}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                            Chưa có gói
                          </span>
                        )}
                        <span className="hidden sm:inline text-[11px] tabular-nums text-slate-400">
                          · {formatShortDate(customer.created_at)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Right Side: Approve (if pending) + Chevron */}
                  <div className="flex shrink-0 items-center gap-2">
                    {canWrite && customer.approval_status === "PENDING" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(event) => {
                          event.stopPropagation();
                          void updateCustomer(customer.id, "APPROVE");
                        }}
                        className="inline-flex h-9 sm:h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={13} />}
                        <span>Duyệt</span>
                      </button>
                    )}

                    <ChevronRight
                      size={18}
                      className="text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-4 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-400">
              <Users size={21} />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-700">Không có khách hàng nào</p>
            <p className="mt-1 text-xs text-slate-500">Thử đổi bộ lọc hoặc tìm theo SĐT / email acc khác.</p>
          </div>
        )}

        {/* Pagination Footer */}
        {visible.length > PAGE_SIZE && (
          <footer className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-xs text-slate-500">
            <span className="tabular-nums">
              Trang <strong className="font-semibold text-ink">{safePage}</strong> / {totalPages} ({visible.length} khách)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="inline-flex h-9 sm:h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft size={14} /> Trước
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                className="inline-flex h-9 sm:h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Sau <ChevronRight size={14} />
              </button>
            </div>
          </footer>
        )}
      </section>

      {/* Customer Detail Sheet / Drawer */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-[100] flex justify-end bg-slate-950/50 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Đóng chi tiết khách hàng"
            onClick={() => setSelectedCustomerId(null)}
            className="hidden sm:block flex-1 cursor-default"
          />

          <section
            id="customer-otp-details"
            role="dialog"
            aria-modal="true"
            aria-label="Chi tiết khách hàng"
            className="relative flex h-[100dvh] w-full flex-col bg-white shadow-2xl sm:max-w-xl sm:border-l sm:border-slate-200"
          >
            {/* Sticky Header */}
            <header className="shrink-0 border-b border-slate-200 bg-slate-50/90 px-4 pt-4 pb-3 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "grid h-11 w-11 shrink-0 place-items-center rounded-full text-base font-bold ring-1",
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
                    <p className="mt-0.5 truncate font-mono text-xs text-slate-600">
                      {selectedContact || selectedCustomer.email || "Chưa có liên hệ"}
                      {selectedCustomer.email && selectedCustomer.email !== selectedContact
                        ? ` · ${selectedCustomer.email}`
                        : ""}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  aria-label="Đóng chi tiết"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-ink active:scale-95 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Thumb-Friendly Quick Action Bar */}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {selectedContact && (
                  <>
                    {otpPortal && selectedNormalizedPhone && (
                      <a
                        href={`https://zalo.me/${selectedNormalizedPhone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                      >
                        <span>Mở Zalo</span>
                        <ExternalLink size={13} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void copyContact(selectedContact)}
                      className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedPhone ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                      <span>{copiedPhone ? "Đã copy SĐT" : "Copy SĐT"}</span>
                    </button>
                  </>
                )}

                {canWrite && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedCustomer)}
                    className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil size={13} />
                    <span>Sửa thông tin</span>
                  </button>
                )}

                {canWrite && (
                  selectedCustomer.approval_status === "PENDING" ? (
                    <>
                      <button
                        type="button"
                        disabled={selectedBusy}
                        onClick={() => void updateCustomer(selectedCustomer.id, "APPROVE")}
                        className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <UserCheck size={14} />
                        <span>Duyệt</span>
                      </button>
                      <button
                        type="button"
                        disabled={selectedBusy}
                        onClick={() => void updateCustomer(selectedCustomer.id, "REJECT")}
                        className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                      >
                        <UserX size={14} />
                        <span>Từ chối</span>
                      </button>
                    </>
                  ) : selectedCustomer.approval_status === "REJECTED" || !selectedCustomer.is_active ? (
                    <button
                      type="button"
                      disabled={selectedBusy}
                      onClick={() => void updateCustomer(selectedCustomer.id, "REACTIVATE")}
                      className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck size={14} />
                      <span>Mở lại</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={selectedBusy}
                      onClick={() => void updateCustomer(selectedCustomer.id, "SUSPEND")}
                      className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Ban size={14} />
                      <span>Tạm khóa</span>
                    </button>
                  )
                )}
              </div>
            </header>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-5">
              {otpPortal ? (
                <AdminUserOtpDetails
                  key={`${selectedCustomer.id}:${otpRevision}`}
                  customer={selectedCustomer}
                  canWrite={canWrite}
                  defaultOpenAssign={selectedHasNoGrants}
                  onGrantsChanged={(grants) => syncCustomerGrants(selectedCustomer.id, grants)}
                />
              ) : (
                <p className="py-8 text-center text-sm text-slate-500">
                  Cổng OTP chưa được bật trên môi trường này.
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Create Customer Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4 backdrop-blur-[2px]">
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
            className="relative z-10 w-full max-w-md overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                  <UserPlus size={17} />
                </span>
                <div>
                  <h2 id="create-user-title" className="text-base font-bold text-ink">
                    Tạo tài khoản khách
                  </h2>
                  <p className="text-xs text-slate-500">Được duyệt ngay sau khi tạo.</p>
                </div>
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => setShowCreate(false)}
                className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <form
              id="create-customer"
              onSubmit={createCustomer}
              className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            >
              {createError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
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
                  className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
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
                  inputMode="tel"
                  autoComplete="off"
                  required
                  maxLength={20}
                  className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-base sm:text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  placeholder="0901234567"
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
                    className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white pl-3 pr-11 text-base sm:text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                    placeholder="Tối thiểu 12 ký tự"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((prev) => !prev)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-9 w-9 place-items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showCreatePassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showCreatePassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 sm:flex sm:justify-end">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setShowCreate(false)}
                  className="h-11 sm:h-10 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex h-11 sm:h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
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

      {/* Edit Customer Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-[130] flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4 backdrop-blur-[2px]">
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
            className="relative z-10 w-full max-w-md overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Pencil size={16} />
                </span>
                <div>
                  <h2 id="edit-user-title" className="text-base font-bold text-ink">
                    Sửa thông tin khách
                  </h2>
                  <p className="text-xs text-slate-500">Đổi tên, SĐT Zalo, email hoặc mật khẩu.</p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingCustomer(null)}
                className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={saveEditCustomer}
              className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            >
              {editError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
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
                  className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    SĐT Zalo <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="090xxxxxxx"
                    maxLength={20}
                    className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-base sm:text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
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
                    className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Mật khẩu mới <span className="font-normal normal-case text-slate-400">(để trống nếu giữ cũ)</span>
                </label>
                <div className="relative">
                  <input
                    type={showEditPassword ? "text" : "password"}
                    value={editForm.password}
                    onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                    placeholder="Tối thiểu 12 ký tự"
                    minLength={12}
                    maxLength={128}
                    className="h-11 sm:h-10 w-full rounded-xl border border-slate-300 bg-white pl-3 pr-11 text-base sm:text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((prev) => !prev)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-9 w-9 place-items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showEditPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showEditPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 sm:flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  disabled={savingEdit}
                  className="h-11 sm:h-10 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex h-11 sm:h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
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
