"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  KeyRound,
  Search,
  Plus,
  CheckCircle2,
  AlertCircle,
  XCircle,
  MoreVertical,
  Edit2,
  Trash2,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Settings,
  GripVertical,
  RotateCcw,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { getAdminCsrfToken } from "@/lib/client/csrf";
import { AdminOtpTabs } from "@/components/admin/AdminOtpTabs";
import { ChatGptMonitorPanel, ChatGptSubscriptionCell, useChatGptMonitors } from "@/components/admin/ChatGptMonitorPanel";

type ColumnKey = "email" | "label" | "status" | "chatgpt" | "totp" | "requests" | "lastRequest";

type ColumnConfig = {
  key: ColumnKey;
  label: string;
  visible: boolean;
};

const COLUMNS_STORAGE_KEY = "accre-otp-accounts-columns-v1";

const DEFAULT_COLUMNS: ColumnConfig[] = [
  { key: "email", label: "Email", visible: true },
  { key: "label", label: "Nhãn", visible: true },
  { key: "status", label: "Trạng thái", visible: true },
  { key: "chatgpt", label: "Gói ChatGPT", visible: true },
  { key: "totp", label: "2FA / TOTP", visible: true },
  { key: "requests", label: "Lượt lấy", visible: true },
  { key: "lastRequest", label: "Lần lấy cuối", visible: true },
];

function loadSavedColumns(): ColumnConfig[] {
  if (typeof window === "undefined") return DEFAULT_COLUMNS;
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS;
    const parsed = JSON.parse(raw) as Array<{ key?: string; visible?: boolean }>;
    if (!Array.isArray(parsed)) return DEFAULT_COLUMNS;
    const byKey = new Map(DEFAULT_COLUMNS.map((col) => [col.key, col]));
    const next: ColumnConfig[] = [];
    for (const item of parsed) {
      const def = item?.key ? byKey.get(item.key as ColumnKey) : undefined;
      if (def && !next.some((c) => c.key === def.key)) {
        next.push({ ...def, visible: typeof item.visible === "boolean" ? item.visible : def.visible });
      }
    }
    for (const def of DEFAULT_COLUMNS) {
      if (!next.some((c) => c.key === def.key)) next.push(def);
    }
    if (!next.some((c) => c.visible)) next[0].visible = true;
    return next;
  } catch {
    return DEFAULT_COLUMNS;
  }
}

type AccountItem = {
  id: string;
  email: string;
  normalized_email?: string;
  label: string | null;
  external_id: string | null;
  status: "ACTIVE" | "DISABLED" | "DEAD";
  totp_configured: boolean;
  totp_algorithm: string;
  totp_digits: number;
  totp_period: number;
  created_at: string;
  updated_at: string;
  last_otp_request_at: string | null;
  total_otp_requests: number;
};

export default function AdminOtpAccountsPageWrapper() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Đang tải danh sách tài khoản...</div>}>
      <AdminOtpAccountsPage />
    </Suspense>
  );
}

function AdminOtpAccountsPage() {
  const searchParams = useSearchParams();
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const monitor = useChatGptMonitors(accounts.map((account) => account.id));

  // Active action menu row id
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Table columns config (order & visibility)
  const [columns, setColumns] = useState<ColumnConfig[]>(DEFAULT_COLUMNS);
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [draggingColKey, setDraggingColKey] = useState<ColumnKey | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setColumns(loadSavedColumns()), 0);
    return () => clearTimeout(timer);
  }, []);

  const updateColumns = (updater: (prev: ColumnConfig[]) => ColumnConfig[]) => {
    setColumns((prev) => {
      const next = updater(prev);
      try {
        window.localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const toggleColumnVisibility = (key: ColumnKey) => {
    updateColumns((prev) => {
      const visibleCount = prev.filter((c) => c.visible).length;
      return prev.map((col) => {
        if (col.key !== key) return col;
        if (col.visible && visibleCount <= 1) return col;
        return { ...col, visible: !col.visible };
      });
    });
  };

  const moveColumn = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= columns.length) return;
    updateColumns((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const handleColDragEnter = (targetKey: ColumnKey) => {
    if (!draggingColKey || draggingColKey === targetKey) return;
    updateColumns((prev) => {
      const fromIndex = prev.findIndex((c) => c.key === draggingColKey);
      const toIndex = prev.findIndex((c) => c.key === targetKey);
      if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const visibleColumns = columns.filter((col) => col.visible);

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountItem | null>(null);
  const [updatingTotpAccount, setUpdatingTotpAccount] = useState<AccountItem | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<AccountItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Add form fields
  const [addEmail, setAddEmail] = useState("");
  const [addLabel, setAddLabel] = useState("");
  const [addExternalId, setAddExternalId] = useState("");
  const [addTotpSecret, setAddTotpSecret] = useState("");
  const [addStatus, setAddStatus] = useState<"ACTIVE" | "DISABLED" | "DEAD">("ACTIVE");
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Edit form fields
  const [editLabel, setEditLabel] = useState("");
  const [editExternalId, setEditExternalId] = useState("");
  const [editStatus, setEditStatus] = useState<"ACTIVE" | "DISABLED" | "DEAD">("ACTIVE");
  const [editPassword, setEditPassword] = useState("");
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editNotice, setEditNotice] = useState("");

  // Update TOTP form fields
  const [newTotpInput, setNewTotpInput] = useState("");
  const [totpLoading, setTotpLoading] = useState(false);
  const [totpError, setTotpError] = useState<string | null>(null);

  // Check URL query action=add on initial mount
  useEffect(() => {
    if (searchParams.get("action") === "add") {
      const timer = setTimeout(() => setShowAddModal(true), 0);
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  // Close contextual menu when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(".contextual-menu-container")) {
        setActiveMenuId(null);
      }
      if (!target.closest(".column-settings-container")) {
        setShowColumnSettings(false);
      }
    };
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        status: statusFilter,
        search,
      });
      const res = await fetch(`/api/admin/otp/accounts?${q.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setAccounts(data.items || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error("Failed to load accounts:", err);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => void fetchAccounts(), 0);
    return () => clearTimeout(timer);
  }, [fetchAccounts]);

  // Handle Add Account
  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddLoading(true);
    setAddError(null);

    try {
      const csrfToken = getAdminCsrfToken();
      const res = await fetch("/api/admin/otp/accounts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          email: addEmail.trim(),
          label: addLabel.trim() || null,
          externalId: addExternalId.trim() || null,
          totpInput: addTotpSecret.trim(),
          status: addStatus,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Không thể tạo tài khoản");
      }

      setShowAddModal(false);
      setAddEmail("");
      setAddLabel("");
      setAddExternalId("");
      setAddTotpSecret("");
      setAddStatus("ACTIVE");
      fetchAccounts();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Đã có lỗi xảy ra");
    } finally {
      setAddLoading(false);
    }
  };

  // Handle Edit Account
  const openEditModal = (acc: AccountItem) => {
    setEditingAccount(acc);
    setEditLabel(acc.label || "");
    setEditExternalId(acc.external_id || "");
    setEditStatus(acc.status);
    setEditPassword("");
    setShowEditPassword(false);
    setEditError(null);
    setEditNotice("");
    setActiveMenuId(null);
  };

  const closeEditModal = () => {
    setEditingAccount(null);
    setEditPassword("");
    setShowEditPassword(false);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setEditLoading(true);
    setEditError(null);

    try {
      const csrfToken = getAdminCsrfToken();
      const res = await fetch(`/api/admin/otp/accounts/${editingAccount.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          label: editLabel.trim() || null,
          externalId: editExternalId.trim() || null,
          status: editStatus,
          ...(editPassword.length > 0 ? { chatgptPassword: editPassword } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Không thể cập nhật tài khoản");
      }

      closeEditModal();
      if (data.checkQueued) setEditNotice("Đã lưu mật khẩu và xếp lịch kiểm tra Plus. Kết quả sẽ cập nhật tự động ở cột Gói ChatGPT.");
      fetchAccounts();
      void monitor.refresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Đã có lỗi xảy ra");
    } finally {
      setEditLoading(false);
    }
  };

  // Handle Quick Status Change
  const handleQuickStatusChange = async (acc: AccountItem, newStatus: "ACTIVE" | "DISABLED" | "DEAD") => {
    setActiveMenuId(null);
    try {
      const csrfToken = getAdminCsrfToken();
      const res = await fetch(`/api/admin/otp/accounts/${acc.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        fetchAccounts();
      }
    } catch (err) {
      console.error("Status update error:", err);
    }
  };

  // Handle Update TOTP
  const openTotpModal = (acc: AccountItem) => {
    setUpdatingTotpAccount(acc);
    setNewTotpInput("");
    setTotpError(null);
    setActiveMenuId(null);
  };

  const handleTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updatingTotpAccount) return;
    setTotpLoading(true);
    setTotpError(null);

    try {
      const csrfToken = getAdminCsrfToken();
      const res = await fetch(`/api/admin/otp/accounts/${updatingTotpAccount.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          newTotpInput: newTotpInput.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Không thể cập nhật TOTP secret");
      }

      setUpdatingTotpAccount(null);
      setNewTotpInput("");
      fetchAccounts();
    } catch (err) {
      setTotpError(err instanceof Error ? err.message : "Đã có lỗi xảy ra");
    } finally {
      setTotpLoading(false);
    }
  };

  // Handle Delete Account
  const handleDeleteAccount = async () => {
    if (!deletingAccount || deleteLoading) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const csrfToken = getAdminCsrfToken();
      const res = await fetch(`/api/admin/otp/accounts/${deletingAccount.id}`, {
        method: "DELETE",
        headers: { "x-csrf-token": csrfToken },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Không thể xóa tài khoản. Vui lòng thử lại.");
      }
      setDeletingAccount(null);
      setEditNotice(`Đã xóa tài khoản ${deletingAccount.email}.`);
      fetchAccounts();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Đã có lỗi xảy ra khi xóa tài khoản.");
    } finally {
      setDeleteLoading(false);
    }
  };

  const totalPages = Math.ceil(total / pageSize) || 1;

  return (
    <div>
      <AdminOtpTabs
        actions={
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition shadow-2xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm tài khoản</span>
          </button>
        }
      />

      <div className="space-y-4">
        <ChatGptMonitorPanel monitor={monitor} onImported={() => void fetchAccounts()} />
        {editNotice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{editNotice}</p>}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm theo email, nhãn, ID..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white transition"
              />
            </div>
            <span className="hidden md:inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-600">
              {total.toLocaleString()} acc
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200 text-xs">
              {([
                { id: "ALL", label: "Tất cả" },
                { id: "ACTIVE", label: "Hoạt động" },
                { id: "DISABLED", label: "Tạm dừng" },
                { id: "DEAD", label: "Die" },
              ] as const).map((st) => (
                <button
                  key={st.id}
                  onClick={() => {
                    setStatusFilter(st.id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium text-[11px] transition cursor-pointer ${
                    statusFilter === st.id
                      ? "bg-white text-slate-900 shadow-2xs font-semibold"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <button
              onClick={() => fetchAccounts()}
              disabled={loading}
              title="Tải lại"
              className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Accounts Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                <tr>
                  {visibleColumns.map((col) => (
                    <th key={col.key} className="py-2.5 px-4 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                  <th className="py-2 px-4 text-right whitespace-nowrap relative column-settings-container">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowColumnSettings((open) => !open)}
                        title="Tùy chỉnh cột hiển thị & kéo thả thứ tự"
                        aria-label="Tùy chỉnh cột hiển thị"
                        aria-expanded={showColumnSettings}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold normal-case tracking-normal transition cursor-pointer ${
                          showColumnSettings
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                        }`}
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Cột</span>
                      </button>
                    </div>

                    {showColumnSettings && (
                      <div className="absolute right-4 top-10 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-left normal-case tracking-normal shadow-xl">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                          <div>
                            <p className="text-xs font-bold text-slate-900">Tùy chỉnh cột</p>
                            <p className="text-[10px] font-normal text-slate-400">Kéo thả để đổi thứ tự hiển thị</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => updateColumns(() => DEFAULT_COLUMNS)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
                            title="Khôi phục mặc định"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Mặc định</span>
                          </button>
                        </div>

                        <div className="space-y-1">
                          {columns.map((col, idx) => {
                            const isDragging = draggingColKey === col.key;
                            return (
                              <div
                                key={col.key}
                                draggable
                                onDragStart={() => setDraggingColKey(col.key)}
                                onDragEnter={() => handleColDragEnter(col.key)}
                                onDragOver={(e) => e.preventDefault()}
                                onDragEnd={() => setDraggingColKey(null)}
                                className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition select-none ${
                                  isDragging
                                    ? "border-slate-900 bg-slate-100/80 opacity-75 shadow-sm"
                                    : "border-transparent bg-slate-50/70 hover:border-slate-200 hover:bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <span
                                    className="text-slate-400 group-hover:text-slate-600 cursor-grab active:cursor-grabbing"
                                    title="Giữ và kéo để đổi vị trí"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </span>
                                  <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={col.visible}
                                      onChange={() => toggleColumnVisibility(col.key)}
                                      className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                                    />
                                    <span className={`truncate font-medium ${col.visible ? "text-slate-800" : "text-slate-400 line-through"}`}>
                                      {col.label}
                                    </span>
                                  </label>
                                </div>

                                <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveColumn(idx, idx - 1)}
                                    title="Đưa lên trước"
                                    className="p-1 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === columns.length - 1}
                                    onClick={() => moveColumn(idx, idx + 1)}
                                    title="Đưa ra sau"
                                    className="p-1 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && accounts.length === 0 ? (
                  <tr>
                    <td colSpan={visibleColumns.length + 1} className="py-12 text-center text-slate-400">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-slate-400" />
                      <span>Đang tải danh sách...</span>
                    </td>
                  </tr>
                ) : accounts.length === 0 ? (
                  <tr>
                    <td colSpan={visibleColumns.length + 1} className="py-12 text-center text-slate-400">
                      Không tìm thấy tài khoản nào phù hợp
                    </td>
                  </tr>
                ) : (
                  accounts.map((acc) => {
                    const isMenuOpen = activeMenuId === acc.id;
                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/50">
                        {visibleColumns.map((col) => {
                          switch (col.key) {
                            case "email":
                              return (
                                <td key={col.key} className="py-2.5 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                                  {acc.email}
                                </td>
                              );
                            case "label":
                              return (
                                <td key={col.key} className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                                  {acc.label ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-slate-100 text-slate-700">
                                      {acc.label}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                              );
                            case "status":
                              return (
                                <td key={col.key} className="py-2.5 px-4 whitespace-nowrap">
                                  {acc.status === "ACTIVE" && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/50">
                                      <CheckCircle2 className="w-3 h-3" />
                                      Hoạt động
                                    </span>
                                  )}
                                  {acc.status === "DISABLED" && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/50">
                                      <AlertCircle className="w-3 h-3" />
                                      Tạm dừng
                                    </span>
                                  )}
                                  {acc.status === "DEAD" && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/50">
                                      <XCircle className="w-3 h-3" />
                                      Die
                                    </span>
                                  )}
                                </td>
                              );
                            case "chatgpt":
                              return (
                                <td key={col.key} className="py-2.5 px-4 whitespace-nowrap">
                                  <ChatGptSubscriptionCell
                                    item={monitor.data?.items.find((item) => item.account_id === acc.id)}
                                    unavailable={Boolean(monitor.error)}
                                    onChanged={() => void monitor.refresh()}
                                  />
                                </td>
                              );
                            case "totp":
                              return (
                                <td key={col.key} className="py-2.5 px-4 whitespace-nowrap">
                                  {acc.totp_configured ? (
                                    <span
                                      className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[10px] bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60"
                                      title="Đã mã hóa AES-256-GCM"
                                    >
                                      Đã bật
                                    </span>
                                  ) : (
                                    <span className="text-rose-500 text-[11px]">Chưa có</span>
                                  )}
                                </td>
                              );
                            case "requests":
                              return (
                                <td key={col.key} className="py-2.5 px-4 text-slate-700 font-semibold text-[11px] tabular-nums whitespace-nowrap">
                                  {acc.total_otp_requests.toLocaleString()}
                                </td>
                              );
                            case "lastRequest":
                              return (
                                <td key={col.key} className="py-2.5 px-4 text-slate-500 text-[11px] tabular-nums whitespace-nowrap">
                                  {acc.last_otp_request_at
                                    ? new Date(acc.last_otp_request_at).toLocaleString("vi-VN")
                                    : "—"}
                                </td>
                              );
                          }
                        })}
                        <td className="py-2.5 px-4 text-right relative contextual-menu-container">
                          <button
                            onClick={() => setActiveMenuId(isMenuOpen ? null : acc.id)}
                            className="p-1 text-slate-400 hover:text-slate-900 rounded hover:bg-slate-100 transition cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {isMenuOpen && (
                            <div className="absolute right-4 top-9 w-40 bg-white border border-slate-200 rounded-xl shadow-lg z-20 py-1 text-left text-xs">
                              <button
                                onClick={() => openEditModal(acc)}
                                className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                                <span>Sửa thông tin</span>
                              </button>
                              <button
                                onClick={() => openTotpModal(acc)}
                                className="w-full px-3 py-1.5 flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                                <span>Đổi mã 2FA</span>
                              </button>
                              <div className="border-t border-slate-100 my-1" />
                              <button
                                onClick={() => handleQuickStatusChange(acc, "ACTIVE")}
                                className="w-full px-3 py-1 text-emerald-700 hover:bg-emerald-50 transition flex items-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Hoạt động</span>
                              </button>
                              <button
                                onClick={() => handleQuickStatusChange(acc, "DISABLED")}
                                className="w-full px-3 py-1 text-amber-700 hover:bg-amber-50 transition flex items-center gap-1.5 cursor-pointer"
                              >
                                <AlertCircle className="w-3 h-3" />
                                <span>Tạm dừng</span>
                              </button>
                              <button
                                onClick={() => handleQuickStatusChange(acc, "DEAD")}
                                className="w-full px-3 py-1 text-rose-700 hover:bg-rose-50 transition flex items-center gap-1.5 cursor-pointer"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Báo hỏng (Die)</span>
                              </button>
                              <div className="border-t border-slate-100 my-1" />
                              <button
                                onClick={() => {
                                  setActiveMenuId(null);
                                  setDeleteError(null);
                                  setDeletingAccount(acc);
                                }}
                                className="w-full px-3 py-1.5 flex items-center gap-2 text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                <span>Xóa tài khoản</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/50 rounded-b-xl flex items-center justify-between text-xs text-slate-500">
            <div>
              Trang <span className="font-semibold text-slate-900">{page}</span> / {totalPages}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* MODAL: ADD ACCOUNT */}
        {showAddModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-bold text-slate-900 text-sm">Thêm Tài Khoản Mới</h3>
                <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {addError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs">
                  {addError}
                </div>
              )}

              <form onSubmit={handleAddSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Email tài khoản *</label>
                  <input
                    type="email"
                    required
                    placeholder="vd: client@icloud.com"
                    value={addEmail}
                    onChange={(e) => setAddEmail(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    TOTP Secret hoặc URI otpauth:// *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Mã Base32 hoặc URI otpauth://..."
                    value={addTotpSecret}
                    onChange={(e) => setAddTotpSecret(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Được mã hóa tức thì bằng AES-256-GCM trên server.
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">Nhãn / Phân loại</label>
                    <input
                      type="text"
                      placeholder="vd: Mail iCloud US"
                      value={addLabel}
                      onChange={(e) => setAddLabel(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">Trạng thái</label>
                    <select
                      value={addStatus}
                      onChange={(e) => setAddStatus(e.target.value as "ACTIVE" | "DISABLED" | "DEAD")}
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="DISABLED">DISABLED</option>
                      <option value="DEAD">DEAD</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-3 py-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={addLoading}
                    className="px-4 py-1.5 bg-slate-900 text-white font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
                  >
                    {addLoading ? "Đang lưu..." : "Tạo tài khoản"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: EDIT ACCOUNT */}
        {editingAccount && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-bold text-slate-900 text-sm">Chỉnh Sửa Tài Khoản</h3>
                <button onClick={closeEditModal} disabled={editLoading} aria-label="Đóng" className="text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {editError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs">
                  {editError}
                </div>
              )}

              <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    disabled
                    value={editingAccount.email}
                    className="w-full px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-500 font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="edit-chatgpt-password" className="block text-slate-600 font-semibold mb-1">Mật khẩu ChatGPT</label>
                  <div className="relative">
                    <input id="edit-chatgpt-password" name="chatgptPassword" type={showEditPassword ? "text" : "password"}
                      autoComplete="new-password" spellCheck={false} maxLength={1024}
                      value={editPassword} onChange={(event) => setEditPassword(event.target.value)}
                      placeholder={monitor.data?.items.some((item) => item.account_id === editingAccount.id) ? "Đã lưu mật khẩu · nhập để thay đổi" : "Nhập mật khẩu để kiểm tra Plus"}
                      className="w-full px-3 py-2 pr-10 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900" />
                    <button type="button" aria-label={showEditPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={showEditPassword}
                      onClick={() => setShowEditPassword((shown) => !shown)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                      {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">Để trống để giữ nguyên mật khẩu đã lưu. Nhập mật khẩu mới và lưu để tự kiểm tra Plus bằng 2FA đang có.</p>
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Nhãn / Phân loại</label>
                  <input
                    type="text"
                    placeholder="vd: iCloud US, Kho 1..."
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Mã tham chiếu (External ID)</label>
                  <input
                    type="text"
                    placeholder="Mã đơn hàng, mã nguồn..."
                    value={editExternalId}
                    onChange={(e) => setEditExternalId(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Trạng thái</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as "ACTIVE" | "DISABLED" | "DEAD")}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="DISABLED">DISABLED</option>
                    <option value="DEAD">DEAD</option>
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={closeEditModal}
                    disabled={editLoading}
                    className="px-3 py-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={editLoading}
                    className="px-4 py-1.5 bg-slate-900 text-white font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
                  >
                    {editLoading ? "Đang lưu..." : editPassword.length > 0 ? "Lưu & kiểm tra Plus" : "Lưu thay đổi"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: UPDATE TOTP SECRET */}
        {updatingTotpAccount && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-bold text-slate-900 text-sm">Cập Nhật TOTP Secret</h3>
                <button onClick={() => setUpdatingTotpAccount(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Nhập secret mới cho tài khoản: <strong className="text-slate-900">{updatingTotpAccount.email}</strong>
              </p>

              {totpError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs">
                  {totpError}
                </div>
              )}

              <form onSubmit={handleTotpSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Mã TOTP Secret mới *</label>
                  <input
                    type="text"
                    required
                    placeholder="Nhập Base32 hoặc chuỗi otpauth://..."
                    value={newTotpInput}
                    onChange={(e) => setNewTotpInput(e.target.value)}
                    className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Khóa cũ sẽ bị ghi đè và mã hóa lại hoàn toàn trên máy chủ.
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setUpdatingTotpAccount(null)}
                    className="px-3 py-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={totpLoading}
                    className="px-4 py-1.5 bg-slate-900 text-white font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
                  >
                    {totpLoading ? "Đang cập nhật..." : "Cập nhật Secret"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: DELETE CONFIRMATION */}
        {deletingAccount && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-xl space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-rose-100 flex items-center justify-center mx-auto text-rose-600">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Xóa tài khoản này?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Bạn có chắc muốn xóa vĩnh viễn tài khoản <strong className="text-slate-900">{deletingAccount.email}</strong> khỏi hệ thống? Khách hàng sẽ không thể lấy mã OTP cho tài khoản này nữa.
                </p>
              </div>

              {deleteError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs text-left">
                  {deleteError}
                </div>
              )}

              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={deleteLoading}
                  onClick={() => {
                    setDeleteError(null);
                    setDeletingAccount(null);
                  }}
                  className="px-3 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={deleteLoading}
                  onClick={handleDeleteAccount}
                  className="px-4 py-1.5 text-xs bg-rose-600 text-white font-semibold rounded-lg hover:bg-rose-700 disabled:opacity-50 transition cursor-pointer"
                >
                  {deleteLoading ? "Đang xóa..." : "Xác nhận xóa"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
