"use client";

import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudDownload,
  Copy,
  FileSpreadsheet,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { AdminOtpTabs } from "@/components/admin/AdminOtpTabs";
import { csrfHeader } from "@/lib/client/csrf";
import { portalDate } from "@/lib/otp/portal-policy";
import { sheetInstant } from "@/lib/otp/sheet-policy";
import { cn } from "@/lib/utils";
import type {
  GoogleSheetStagingView,
  StagedAccountView,
  StagedGrantMatchStatus,
  StagedGrantView,
} from "@/lib/otp/google-sheet-sync";

type Filter = "ALL" | "MATCHED" | "NO_PHONE" | "NOT_REGISTERED" | "NEW_ACC";

function daysRemaining(endsOn: string | null, now: number) {
  if (!endsOn) return null;
  const iso = sheetInstant(endsOn, true);
  if (!iso) return null;
  const diff = Date.parse(iso) - now;
  return Math.ceil(diff / 86_400_000);
}

function matchBadge(status: StagedGrantMatchStatus, alreadyLive: boolean) {
  if (status === "MATCHED") {
    return alreadyLive
      ? { label: "Đã có trên web", cls: "border-blue-200 bg-blue-50 text-blue-700" }
      : { label: "Sẵn sàng gắn gói", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  }
  if (status === "NO_PHONE") {
    return { label: "Chưa có SĐT", cls: "border-slate-200 bg-slate-100 text-slate-600" };
  }
  if (status === "NOT_REGISTERED") {
    return { label: "Chưa đăng ký web", cls: "border-rose-200 bg-rose-50 text-rose-700" };
  }
  if (status === "UNAPPROVED") {
    return { label: "Chưa duyệt / Khóa", cls: "border-amber-200 bg-amber-50 text-amber-800" };
  }
  return { label: "Sai ngày hạn", cls: "border-rose-200 bg-rose-50 text-rose-700" };
}

function accountStatusBadge(status: StagedAccountView["status"]) {
  if (status === "ACTIVE") return { label: "Sống", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  if (status === "DEAD") return { label: "Đi / Die", cls: "border-rose-200 bg-rose-50 text-rose-700" };
  return { label: "Tạm dừng", cls: "border-amber-200 bg-amber-50 text-amber-800" };
}

export function AdminGoogleSheetSync({
  initial,
  endpointUrl,
}: {
  initial: GoogleSheetStagingView;
  endpointUrl: string;
}) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [loading, setLoading] = useState(false);
  const [applyingTarget, setApplyingTarget] = useState<string | null>(null);
  const [confirmApply, setConfirmApply] = useState<{ mode: "ALL" | "ONE"; email?: string } | null>(null);
  const [showSetup, setShowSetup] = useState(!initial.hasData);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/otp/google-sheet", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) throw new Error(body.message || "Không tải được dữ liệu đồng bộ.");
      setData(body.data as GoogleSheetStagingView);
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : "Lỗi kết nối." });
    } finally {
      setLoading(false);
    }
  }

  async function executeApply(mode: "ALL" | "ONE", email?: string) {
    const key = mode === "ALL" ? "ALL" : (email ?? "ONE");
    setApplyingTarget(key);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/otp/google-sheet", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify(
          mode === "ALL"
            ? { action: "APPLY_ALL", revokeMissingGrants: false }
            : { action: "APPLY_ONE", accountEmail: email, revokeMissingGrants: false },
        ),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) throw new Error(body.message || "Không áp dụng được dữ liệu.");
      if (body.data) setData(body.data as GoogleSheetStagingView);
      setConfirmApply(null);
      setNotice({ tone: "success", text: body.message || "Đã áp dụng lên bảng chính." });
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : "Lỗi kết nối." });
    } finally {
      setApplyingTarget(null);
    }
  }

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpointUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      setNotice({ tone: "error", text: "Không thể sao chép URL." });
    }
  }

  const filteredAccounts = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("vi");
    return data.accounts.filter((acc) => {
      const matchesFilter =
        filter === "ALL" ||
        (filter === "NEW_ACC" && !acc.existsInLive) ||
        (filter === "MATCHED" && acc.grants.some((g) => g.matchStatus === "MATCHED")) ||
        (filter === "NO_PHONE" && acc.grants.some((g) => g.matchStatus === "NO_PHONE")) ||
        (filter === "NOT_REGISTERED" && acc.grants.some((g) => g.matchStatus === "NOT_REGISTERED"));

      if (!matchesFilter) return false;
      if (!term) return true;
      const haystack = [
        acc.email,
        ...acc.grants.flatMap((g) => [g.customerName, g.phone, g.matchedCustomerName]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("vi");
      return haystack.includes(term);
    });
  }, [data.accounts, filter, query]);

  const filterPills: Array<{ id: Filter; label: string; count: number }> = [
    { id: "ALL", label: "Tất cả acc", count: data.counts.accounts },
    { id: "MATCHED", label: "Có khách khớp", count: data.counts.matchedGrants },
    { id: "NO_PHONE", label: "Chưa có SĐT", count: data.counts.noPhoneGrants },
    { id: "NOT_REGISTERED", label: "Chưa đăng ký web", count: data.counts.notRegisteredGrants },
    { id: "NEW_ACC", label: "Acc mới", count: data.counts.newAccounts },
  ];

  return (
    <div>
      <AdminOtpTabs
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
            >
              <HelpCircle size={14} />
              <span className="hidden sm:inline">Cài đặt kết nối</span>
            </button>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Tải lại</span>
            </button>
          </>
        }
      />

      <div className="space-y-3">
        {/* Safe Isolation Banner */}
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck size={19} className="mt-0.5 shrink-0 text-emerald-700" />
            <div className="min-w-0 text-xs">
              <p className="font-bold text-emerald-900">
                Sheet đồng bộ cách ly an toàn (chỉ lọc acc ACC SHARE)
              </p>
              <p className="mt-0.5 text-emerald-800/90">
                Dữ liệu từ Google Sheets chỉ lưu riêng ở tab này để bạn kiểm tra — <strong>không tự sửa</strong> bảng quản lý cũ hay quyền OTP của khách cho đến khi bạn bấm <strong>Áp dụng</strong>.
              </p>
            </div>
          </div>

          {data.hasData && (
            <button
              type="button"
              disabled={Boolean(applyingTarget) || data.counts.accounts === 0}
              onClick={() => setConfirmApply({ mode: "ALL" })}
              className="inline-flex h-10 sm:h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <UploadCloud size={15} />
              <span>Áp dụng tất cả lên bảng chính</span>
            </button>
          )}
        </div>

        {/* Toast / Inline Feedback */}
        {notice && (
          <div
            role="status"
            className={cn(
              "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold",
              notice.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700",
            )}
          >
            <span className="flex items-center gap-2">
              {notice.tone === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              {notice.text}
            </span>
            <button type="button" onClick={() => setNotice(null)} className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Collapsible Setup Card */}
        {showSetup && (
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                <FileSpreadsheet size={16} className="text-emerald-600" />
                Kết nối Google Sheets vào tab này
              </h2>
              {data.hasData && (
                <button
                  type="button"
                  onClick={() => setShowSetup(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">URL API đồng bộ</p>
                <p className="mt-0.5 break-all font-mono text-xs font-semibold text-ink">{endpointUrl}</p>
              </div>
              <button
                type="button"
                onClick={() => void copyEndpoint()}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 cursor-pointer"
              >
                {copiedUrl ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedUrl ? "Đã sao chép" : "Sao chép URL"}</span>
              </button>
            </div>

            <ol className="list-decimal space-y-1.5 pl-4 text-slate-600 leading-5">
              <li>
                Trên <strong>Vercel → Settings → Environment Variables</strong>, thêm biến{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-ink">GOOGLE_SHEETS_SYNC_SECRET</code>{" "}
                (chuỗi ngẫu nhiên ≥ 16 ký tự) rồi Redeploy.
              </li>
              <li>
                Trên Google Sheet (tab <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">GPT PLUS</code>), vào{" "}
                <strong>Tiện ích mở rộng → Apps Script</strong>, dán file{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">scripts/google-sheets-otp-sync.gs</code> rồi lưu.
              </li>
              <li>
                Tải lại Google Sheet → chọn menu <strong>AccRe Sync → Cấu hình URL & Secret</strong> → bấm{" "}
                <strong>Đồng bộ lên Web</strong>. Dữ liệu sẽ hiện ngay tại tab này.
              </li>
            </ol>
          </section>
        )}

        {/* Synced Data Workspace */}
        {!data.hasData ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center shadow-2xs">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
              <CloudDownload size={22} />
            </span>
            <p className="mt-3 text-sm font-bold text-ink">Chưa có bản đồng bộ nào từ Google Sheets</p>
            <p className="mt-1 text-xs text-slate-500">
              Khi bạn chạy đồng bộ trên Google Sheets, toàn bộ acc <strong>ACC SHARE</strong> sẽ hiện tại đây để bạn đối chiếu trước khi áp dụng.
            </p>
          </div>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {/* Sync Metadata + Search + Filter Pills */}
            <div className="space-y-2.5 border-b border-slate-200/80 p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Tab: <strong className="font-semibold text-ink">{data.sheetName}</strong>
                  </span>
                  <span>
                    Đồng bộ lúc: <strong className="font-semibold text-ink">{portalDate(data.syncedAt)}</strong>
                  </span>
                  {data.lastAppliedAt && (
                    <span>
                      Áp dụng gần nhất: <strong className="font-semibold text-emerald-700">{portalDate(data.lastAppliedAt)}</strong>
                    </span>
                  )}
                </div>
                {data.accountsIgnoredNonShare > 0 && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                    Đã bỏ qua {data.accountsIgnoredNonShare} acc dùng riêng
                  </span>
                )}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tìm email acc, tên khách hoặc SĐT..."
                  className="h-11 sm:h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-9 text-base sm:text-sm text-ink outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/15"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {filterPills.map((pill) => {
                  const active = filter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setFilter(pill.id)}
                      className={cn(
                        "inline-flex h-9 sm:h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition whitespace-nowrap cursor-pointer",
                        active
                          ? "border-ink bg-ink text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-ink",
                      )}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none",
                          active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500",
                        )}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {data.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle size={14} /> Cảnh báo từ lần đồng bộ gần nhất:
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                    {data.warnings.slice(0, 6).map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Accounts List */}
            {filteredAccounts.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-slate-500">Không có acc SHARE nào khớp bộ lọc.</p>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {filteredAccounts.map((acc) => {
                  const st = accountStatusBadge(acc.status);
                  const applyingThis = applyingTarget === acc.email;
                  return (
                    <article key={acc.email} className="space-y-3 p-3.5 sm:p-4">
                      {/* Account Header */}
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="break-all font-mono text-sm font-bold text-ink">{acc.email}</span>
                            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", st.cls)}>
                              {st.label}
                            </span>
                            {acc.existsInLive ? (
                              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                Đã có trên bảng chính
                              </span>
                            ) : (
                              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                                Acc mới
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Lock size={11} className={acc.hasPassword ? "text-emerald-600" : "text-slate-300"} />
                              {acc.hasPassword ? "Pass đã mã hóa" : "Chưa có Pass"}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <KeyRound size={11} className={acc.hasTotp && !acc.totpInvalid ? "text-emerald-600" : "text-rose-500"} />
                              {acc.totpInvalid ? "2FA lỗi định dạng" : acc.hasTotp ? "2FA đã mã hóa" : "Thiếu 2FA"}
                            </span>
                            <span>Ghi: {acc.recordedOn}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={Boolean(applyingTarget) || (!acc.existsInLive && (!acc.hasTotp || acc.totpInvalid))}
                          onClick={() => setConfirmApply({ mode: "ONE", email: acc.email })}
                          className="inline-flex h-9 sm:h-8 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                        >
                          {applyingThis ? <Loader2 size={13} className="animate-spin" /> : <UploadCloud size={13} />}
                          <span>Áp dụng acc này</span>
                        </button>
                      </div>

                      {/* Customer Grant Rows under this Account */}
                      {acc.grants.length > 0 ? (
                        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/40">
                          {acc.grants.map((grant: StagedGrantView, idx: number) => {
                            const badge = matchBadge(grant.matchStatus, grant.alreadyGrantedLive);
                            const remain = daysRemaining(grant.endsOn, data.now);
                            return (
                              <div
                                key={`${acc.email}-${idx}`}
                                className="flex flex-col gap-1.5 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="font-semibold text-ink">
                                    {grant.customerName || grant.matchedCustomerName || "Khách"}
                                  </span>
                                  {grant.phone && (
                                    <span className="font-mono text-slate-600">{grant.phone}</span>
                                  )}
                                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", badge.cls)}>
                                    {badge.label}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-slate-500">
                                  <span>
                                    {grant.startsOn || "—"} → <strong className="text-slate-700">{grant.endsOn || "—"}</strong>
                                  </span>
                                  {remain !== null && (
                                    <span
                                      className={cn(
                                        "rounded-md px-1.5 py-0.5 font-semibold",
                                        remain <= 0
                                          ? "bg-rose-100 text-rose-700"
                                          : remain <= 3
                                            ? "bg-amber-100 text-amber-800"
                                            : "bg-emerald-100/80 text-emerald-800",
                                      )}
                                    >
                                      {remain <= 0 ? "Hết hạn" : `Còn ${remain} ngày`}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs italic text-slate-400">Chưa có dòng khách nào dưới acc này trên Sheet.</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Confirm Apply Modal */}
      {confirmApply && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Đóng hộp thoại xác nhận"
            disabled={Boolean(applyingTarget)}
            onClick={() => setConfirmApply(null)}
            className="fixed inset-0 cursor-default"
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md overflow-hidden rounded-t-2xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl"
          >
            <h3 className="text-base font-bold text-ink">
              {confirmApply.mode === "ALL"
                ? "Áp dụng toàn bộ lên bảng chính?"
                : `Áp dụng acc ${confirmApply.email}?`}
            </h3>
            <p className="mt-2 text-xs leading-5 text-slate-600">
              Hệ thống sẽ thêm/cập nhật acc SHARE và gắn gói OTP cho các dòng khách <strong>đã khớp SĐT</strong> sang bảng quản lý chính (<code className="font-mono">/admin/otp</code>). Các dòng chưa có SĐT được bỏ qua và <strong>không xóa</strong> gói cũ đang hoạt động.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
              <button
                type="button"
                disabled={Boolean(applyingTarget)}
                onClick={() => setConfirmApply(null)}
                className="h-11 sm:h-9 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(applyingTarget)}
                onClick={() => void executeApply(confirmApply.mode, confirmApply.email)}
                className="inline-flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {applyingTarget ? <Loader2 size={15} className="animate-spin" /> : <UploadCloud size={15} />}
                <span>{applyingTarget ? "Đang áp dụng…" : "Xác nhận áp dụng"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
