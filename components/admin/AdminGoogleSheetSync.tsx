"use client";

import {
  Check,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  RefreshCw,
  Search,
  UploadCloud,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdminOtpTabs } from "@/components/admin/AdminOtpTabs";
import { AdminSessionDialog } from "@/components/admin/AdminSessionDialog";
import { csrfHeader } from "@/lib/client/csrf";
import { portalDate } from "@/lib/otp/portal-policy";
import { sheetInstant, sheetUsage } from "@/lib/otp/sheet-policy";
import type {
  GoogleSheetStagingView,
  StagedAccountView,
  StagedGrantMatchStatus,
  StagedGrantView,
} from "@/lib/otp/google-sheet-sync";
import styles from "./otp-sheet.module.css";

type SecretField = "password" | "totp";
type Filter = "all" | "soon" | "expired" | "matched" | "no_phone" | "not_registered";

class AdminSessionError extends Error {
  constructor(readonly reason: "reauth" | "expired") {
    super(reason);
  }
}

function matchTag(status: StagedGrantMatchStatus, alreadyLive: boolean) {
  if (status === "MATCHED") {
    return alreadyLive
      ? { text: "Đã trên web", color: "#1d4ed8", bg: "#dbeafe" }
      : { text: "Khớp web", color: "#15803d", bg: "#dcfce7" };
  }
  if (status === "NO_PHONE") return { text: "Chưa có SĐT", color: "#64748b", bg: "#f1f5f9" };
  if (status === "NOT_REGISTERED") return { text: "Chưa đk web", color: "#be123c", bg: "#ffe4e6" };
  if (status === "UNAPPROVED") return { text: "Chưa duyệt", color: "#b45309", bg: "#fef3c7" };
  return { text: "Sai ngày", color: "#be123c", bg: "#ffe4e6" };
}

function grantUsage(g: StagedGrantView, now: number) {
  const start = g.startsOn ? sheetInstant(g.startsOn, false) : null;
  const end = g.endsOn ? sheetInstant(g.endsOn, true) : null;
  if (!start || !end) return null;
  return sheetUsage(start, end, now);
}

export function AdminGoogleSheetSync({
  initial,
  endpointUrl,
}: {
  initial: GoogleSheetStagingView;
  endpointUrl: string;
}) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(initial.now);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [secrets, setSecrets] = useState<Record<string, Partial<Record<SecretField, string>>>>({});
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<{ key: string; label: string } | null>(null);
  const copyTimer = useRef<number | null>(null);
  const [confirmApply, setConfirmApply] = useState<{ mode: "ALL" | "ONE"; email?: string } | null>(null);
  const [showSetup, setShowSetup] = useState(!initial.hasData);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [authIssue, setAuthIssue] = useState<"reauth" | "expired" | null>(null);
  const pendingAction = useRef<{ key: string; work: () => Promise<void> } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => () => {
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
  }, []);

  // Background refresh every 30s when tab is active
  useEffect(() => {
    if (busy || authIssue) return;
    let disposed = false;
    let refreshing = false;
    const poll = async () => {
      if (document.visibilityState !== "visible" || refreshing) return;
      refreshing = true;
      try {
        const res = await fetch("/api/admin/otp/google-sheet", { cache: "no-store" });
        if (res.status === 401) {
          if (!disposed) {
            setSecrets({});
            setVisible({});
            setCopied(null);
            setAuthIssue("expired");
          }
          return;
        }
        if (!res.ok) return;
        const body = await res.json();
        if (!disposed && body?.data) {
          setData(body.data as GoogleSheetStagingView);
          setNow(body.data.now ?? Date.now());
        }
      } catch {
        // ignore transient refresh failure
      } finally {
        refreshing = false;
      }
    };
    const onFocus = () => { void poll(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const timer = window.setInterval(onFocus, 30_000);
    return () => {
      disposed = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.clearInterval(timer);
    };
  }, [busy, authIssue]);

  async function request(body?: unknown) {
    const res = await fetch(
      "/api/admin/otp/google-sheet",
      body
        ? {
            method: "POST",
            headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
            body: JSON.stringify(body),
          }
        : { cache: "no-store" },
    );
    const result = await res.json().catch(() => ({}));
    if (res.status === 401) throw new AdminSessionError("expired");
    if (result.code === "REAUTH_REQUIRED") throw new AdminSessionError("reauth");
    if (!res.ok) throw new Error(result.message || "Chưa thực hiện được thao tác.");
    return result;
  }

  async function run(key: string, work: () => Promise<void>) {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (err) {
      if (err instanceof AdminSessionError) {
        pendingAction.current = { key, work };
        setSecrets({});
        setVisible({});
        setCopied(null);
        setAuthIssue(err.reason);
      } else {
        setError(err instanceof Error ? err.message : "Lỗi kết nối.");
      }
    } finally {
      setBusy("");
    }
  }

  async function secretValue(acc: StagedAccountView, field: SecretField): Promise<string> {
    const cached = secrets[acc.email]?.[field];
    if (cached !== undefined) return cached;
    const configured = field === "password" ? acc.hasPassword : acc.hasTotp;
    if (!configured) return "";
    const result = await request({ action: "REVEAL", accountEmail: acc.email, field });
    setSecrets((prev) => ({ ...prev, [acc.email]: { ...prev[acc.email], [field]: result.value } }));
    return result.value;
  }

  async function reveal(acc: StagedAccountView, field: SecretField) {
    const key = `${acc.email}-${field}`;
    if (visible[key]) {
      setVisible((prev) => ({ ...prev, [key]: false }));
      return;
    }
    await run(key, async () => {
      await secretValue(acc, field);
      setVisible((prev) => ({ ...prev, [key]: true }));
    });
  }

  async function copyAccount(acc: StagedAccountView, field: "email" | SecretField) {
    const key = `${acc.email}-${field}`;
    const label = field === "email" ? "Email" : field === "password" ? "Pass" : "2FA";
    setCopied(null);
    await run(`copy-${key}`, async () => {
      const value = field === "email" ? acc.email : await secretValue(acc, field);
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        throw new Error("Chưa sao chép được. Bấm mắt để xem và sao chép thủ công.");
      }
      setCopied({ key, label });
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(null), 2000);
    });
  }

  async function executeApply(mode: "ALL" | "ONE", email?: string) {
    await run(mode === "ALL" ? "apply-all" : `apply-${email}`, async () => {
      const result = await request(
        mode === "ALL"
          ? { action: "APPLY_ALL", revokeMissingGrants: false }
          : { action: "APPLY_ONE", accountEmail: email, revokeMissingGrants: false },
      );
      if (result.data) {
        setData(result.data as GoogleSheetStagingView);
        setNow(result.data.now ?? Date.now());
      }
      setConfirmApply(null);
      setNotice(result.message || "Đã áp dụng sang bảng quản lý chính.");
    });
  }

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpointUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      setError("Không thể sao chép URL.");
    }
  }

  const shown = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("vi");
    return data.accounts.filter((acc) => {
      if (term) {
        const hay = [
          acc.email,
          ...acc.grants.flatMap((g) => [g.customerName, g.phone, g.matchedCustomerName]),
        ]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase("vi");
        if (!hay.includes(term)) return false;
      }
      if (filter === "all") return true;
      if (filter === "matched") return acc.grants.some((g) => g.matchStatus === "MATCHED");
      if (filter === "no_phone") return acc.grants.some((g) => g.matchStatus === "NO_PHONE");
      if (filter === "not_registered") return acc.grants.some((g) => g.matchStatus === "NOT_REGISTERED");
      return acc.grants.some((g) => {
        const d = grantUsage(g, now);
        return d && (filter === "expired" ? d.remaining === 0 : !d.upcoming && d.remaining > 0 && d.remaining <= 3);
      });
    });
  }, [data.accounts, filter, now, query]);

  const soonCount = useMemo(() => {
    let total = 0;
    for (const acc of data.accounts) {
      for (const g of acc.grants) {
        const d = grantUsage(g, now);
        if (d && !d.upcoming && d.remaining > 0 && d.remaining <= 3) total += 1;
      }
    }
    return total;
  }, [data.accounts, now]);

  const expiredCount = useMemo(() => {
    let total = 0;
    for (const acc of data.accounts) {
      for (const g of acc.grants) {
        const d = grantUsage(g, now);
        if (d && d.remaining === 0) total += 1;
      }
    }
    return total;
  }, [data.accounts, now]);

  function accountCells(acc: StagedAccountView, rowSpan: number, index: number) {
    const copyLine = (field: "email" | SecretField, label: string) => {
      const configured = field === "email" || (field === "password" ? acc.hasPassword : acc.hasTotp);
      const key = `${acc.email}-${field}`;
      const value =
        field === "email"
          ? acc.email
          : visible[key]
            ? secrets[acc.email]?.[field] ?? "••••••••"
            : configured
              ? "••••••••"
              : "Chưa có";

      return (
        <div className={styles.credentialLine} key={field}>
          <button
            type="button"
            className={`${styles.copyLine} ${copied?.key === key ? styles.copied : ""}`}
            aria-label={`Sao chép ${label} acc ${index + 1}`}
            title={`Bấm để sao chép ${label}`}
            disabled={!!busy || !configured}
            onClick={() => { void copyAccount(acc, field); }}
          >
            <span className={styles.credentialLabel}>{label}</span>
            <span className={styles.credentialValue}>{value}</span>
            {copied?.key === key && <Check size={15} aria-hidden="true" />}
          </button>
          {field !== "email" && (
            <button
              type="button"
              className={styles.viewSecret}
              disabled={!!busy || !configured}
              title={visible[key] ? `Ẩn ${label}` : `Xem ${label}`}
              aria-label={`${visible[key] ? "Ẩn" : "Xem"} ${label} acc ${index + 1}`}
              onClick={() => { void reveal(acc, field); }}
            >
              {visible[key] ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          )}
        </div>
      );
    };

    const statusLabel = acc.status === "ACTIVE" ? "Sống" : acc.status === "DEAD" ? "Đi" : "Tạm dừng";
    const statusClass = acc.status === "ACTIVE" ? styles.active : acc.status === "DEAD" ? styles.expired : styles.paused;

    return (
      <>
        <td rowSpan={rowSpan} className={styles.number}>
          {index + 1}
        </td>
        <td rowSpan={rowSpan} className={styles.account}>
          <div className={styles.credentials}>
            {copyLine("email", "Email")}
            {copyLine("password", "Pass")}
            {copyLine("totp", "2FA")}
          </div>
          <div className={styles.accountTools}>
            <span
              className={statusClass}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 5,
                fontSize: 12,
                fontWeight: 700,
                padding: "4px 6px",
              }}
              title={acc.existsInLive ? "Acc đã có trên bảng chính" : "Acc mới từ Google Sheet"}
            >
              {statusLabel} · {acc.existsInLive ? "Đã có" : "Mới"}
            </span>
            <button
              type="button"
              disabled={!!busy || (!acc.existsInLive && (!acc.hasTotp || acc.totpInvalid))}
              onClick={() => setConfirmApply({ mode: "ONE", email: acc.email })}
              title="Áp dụng riêng acc này sang bảng chính /admin/otp"
            >
              <UploadCloud size={14} />
              Áp dụng
            </button>
          </div>
        </td>
      </>
    );
  }

  return (
    <div className={styles.sheet}>
      <AdminOtpTabs
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs cursor-pointer"
            >
              <HelpCircle size={15} />
              <span className="hidden sm:inline">Kết nối</span>
            </button>
            {data.hasData && (
              <button
                type="button"
                disabled={!!busy || data.counts.accounts === 0}
                onClick={() => setConfirmApply({ mode: "ALL" })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white shadow-2xs hover:bg-emerald-800 transition disabled:opacity-50 cursor-pointer"
              >
                <UploadCloud size={15} />
                <span className="sm:hidden">Áp dụng</span>
                <span className="hidden sm:inline">Áp dụng lên bảng chính</span>
              </button>
            )}
          </>
        }
      />

      {showSetup && (
        <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-2xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm text-ink">Kết nối Google Sheets (cách ly an toàn — không đè bảng chính)</strong>
            {data.hasData && (
              <button
                type="button"
                onClick={() => setShowSetup(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Đóng hướng dẫn"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-0 break-all rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-ink">
              {endpointUrl}
            </code>
            <button
              type="button"
              onClick={() => void copyEndpoint()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copiedUrl ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
              {copiedUrl ? "Đã copy" : "Copy URL"}
            </button>
          </div>
          <p className="text-slate-500">
            Tự động đồng bộ mỗi 5 phút từ tab <strong>{data.sheetName || "GPT PLUS"}</strong> (chỉ lấy <code>ACC SHARE</code>). Bảng chính <code>/admin/otp</code> chỉ thay đổi khi bạn chủ động bấm <strong>Áp dụng</strong>.
          </p>
        </div>
      )}

      {/* Compact Spreadsheet Toolbar (Matches AdminOtpSheet) */}
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Search size={16} />
          <input
            aria-label="Tìm trong Sheet đồng bộ"
            placeholder="Tìm email, tên khách, SĐT…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        <select
          aria-label="Lọc bảng đồng bộ"
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
        >
          <option value="all">Tất cả ({data.counts.accounts} acc)</option>
          <option value="soon">Còn 1–3 ngày ({soonCount})</option>
          <option value="expired">Đã hết hạn ({expiredCount})</option>
          <option value="matched">Đã khớp web ({data.counts.matchedGrants})</option>
          <option value="no_phone">Chưa có SĐT ({data.counts.noPhoneGrants})</option>
          <option value="not_registered">Chưa đk web ({data.counts.notRegisteredGrants})</option>
        </select>

        <button
          type="button"
          disabled={!!busy}
          onClick={() => {
            void run("refresh", async () => {
              const result = await request();
              setData(result.data as GoogleSheetStagingView);
              setNow(result.data.now ?? Date.now());
            });
          }}
        >
          <RefreshCw size={14} className={busy === "refresh" ? "animate-spin" : ""} />
          Tải lại
        </button>

        <div className={styles.toolbarStats}>
          <span><strong>{data.counts.accounts}</strong> acc SHARE</span>
          <span><strong>{data.counts.totalGrants}</strong> khách</span>
          {soonCount > 0 && <span className={styles.soonBadge}><strong>{soonCount}</strong> sắp hết</span>}
          {expiredCount > 0 && <span className={styles.unsavedBadge}><strong>{expiredCount}</strong> hết hạn</span>}
        </div>
      </div>

      {error && <p role="alert" className={styles.error}>{error}</p>}
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? `Đã sao chép ${copied.label}` : ""}
      </span>

      {/* Spreadsheet Grid Table */}
      <div className={styles.tableWrap} tabIndex={0} aria-label="Bảng Sheet đồng bộ từ Google Sheets">
        <table className={styles.table} style={{ minWidth: 1220 }}>
          <colgroup>
            {[44, 360, 210, 128, 118, 118, 88, 114].map((width, i) => (
              <col key={i} style={{ width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {["TT", "Tài Khoản", "Khách", "SĐT", "Ngày bắt đầu", "Ngày hết hạn", "Đã dùng", "Còn lại"].map(
                (label, i) => (
                  <th
                    key={label}
                    className={i === 0 ? styles.number : i === 1 ? styles.account : ""}
                  >
                    {label}
                  </th>
                ),
              )}
            </tr>
          </thead>

          {shown.map((acc, index) => {
            const rows = acc.grants;
            const count = Math.max(1, rows.length);
            return (
              <tbody key={acc.email} className={!acc.existsInLive ? styles.newGroup : ""}>
                {rows.length > 0 ? (
                  rows.map((grant, rowIdx) => {
                    const days = grantUsage(grant, now);
                    const tag = matchTag(grant.matchStatus, grant.alreadyGrantedLive);
                    return (
                      <tr key={`${acc.email}-${rowIdx}`}>
                        {rowIdx === 0 && accountCells(acc, count, index)}
                        <td style={{ verticalAlign: "middle", paddingInline: 8 }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                            <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {grant.customerName || grant.matchedCustomerName || "—"}
                            </span>
                            <span
                              style={{
                                flexShrink: 0,
                                borderRadius: 9999,
                                padding: "2px 6px",
                                fontSize: 10,
                                fontWeight: 700,
                                background: tag.bg,
                                color: tag.color,
                                whiteSpace: "nowrap",
                              }}
                            >
                              {tag.text}
                            </span>
                          </div>
                        </td>
                        <td style={{ verticalAlign: "middle", fontFamily: "Consolas, monospace", fontSize: 13, textAlign: "center" }}>
                          {grant.phone || <span style={{ opacity: 0.45 }}>—</span>}
                        </td>
                        <td style={{ verticalAlign: "middle", textAlign: "center", fontVariantNumeric: "tabular-nums", fontSize: 13 }}>
                          {grant.startsOn || "—"}
                        </td>
                        <td style={{ verticalAlign: "middle", textAlign: "center", fontVariantNumeric: "tabular-nums", fontSize: 13, fontWeight: 600 }}>
                          {grant.endsOn || "—"}
                        </td>
                        <td className={styles.days} style={{ verticalAlign: "middle", paddingTop: 5 }}>
                          {days ? `${days.used} ngày` : "—"}
                        </td>
                        <td className={styles.days} style={{ verticalAlign: "middle", paddingTop: 5 }}>
                          <span
                            className={
                              !days
                                ? ""
                                : days.upcoming
                                  ? styles.upcoming
                                  : days.remaining === 0
                                    ? styles.expired
                                    : days.remaining <= 3
                                      ? styles.soon
                                      : styles.active
                            }
                          >
                            {!days
                              ? "—"
                              : days.upcoming
                                ? "Chưa bắt đầu"
                                : days.remaining === 0
                                  ? "Đã hết hạn"
                                  : `${days.remaining} ngày`}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    {accountCells(acc, 1, index)}
                    <td colSpan={6} className={styles.emptyCustomer}>
                      Chưa có dòng khách nào trên Google Sheet cho acc này.
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}

          {!shown.length && (
            <tbody>
              <tr>
                <td colSpan={8} className={styles.empty}>
                  {data.hasData
                    ? "Không có tài khoản nào khớp bộ lọc."
                    : "Chưa có dữ liệu đồng bộ từ Google Sheets."}
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>

      {/* Compact Footer Status Line */}
      <div className={styles.bottom}>
        <span>
          {data.hasData ? (
            <>
              Tab <strong>{data.sheetName}</strong> · Đồng bộ lúc{" "}
              <strong>{portalDate(data.syncedAt)}</strong>
              {data.lastAppliedAt ? (
                <> · Áp dụng gần nhất: <strong>{portalDate(data.lastAppliedAt)}</strong></>
              ) : (
                <> · Chưa áp dụng sang bảng chính (bảng cũ đang an toàn)</>
              )}
            </>
          ) : (
            "Đang chờ lần đồng bộ đầu tiên từ Google Sheets."
          )}
        </span>
        {data.accountsIgnoredNonShare > 0 && (
          <span>Đã tự bỏ qua {data.accountsIgnoredNonShare} acc dùng riêng</span>
        )}
      </div>

      {/* Re-auth dialog for revealing Pass / 2FA */}
      {authIssue && (
        <AdminSessionDialog
          reason={authIssue}
          onClose={() => {
            setAuthIssue(null);
            pendingAction.current = null;
          }}
          onExpired={() => {
            setAuthIssue("expired");
            pendingAction.current = null;
          }}
          onVerified={async () => {
            const pending = pendingAction.current;
            pendingAction.current = null;
            setAuthIssue(null);
            if (pending) await run(pending.key, pending.work);
          }}
        />
      )}

      {/* Confirm Apply Modal */}
      {confirmApply && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/55 sm:items-center sm:p-4 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Đóng hộp thoại xác nhận"
            disabled={!!busy}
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
              Hệ thống sẽ cập nhật acc SHARE và gắn gói OTP cho các dòng khách <strong>đã khớp SĐT</strong> sang bảng quản lý chính (<code className="font-mono">/admin/otp</code>). Các dòng chưa có SĐT được bỏ qua và <strong>không xóa</strong> gói cũ đang chạy.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end">
              <button
                type="button"
                disabled={!!busy}
                onClick={() => setConfirmApply(null)}
                className="h-11 sm:h-9 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => void executeApply(confirmApply.mode, confirmApply.email)}
                className="inline-flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {busy.startsWith("apply-") ? <Loader2 size={15} className="animate-spin" /> : <UploadCloud size={15} />}
                <span>{busy.startsWith("apply-") ? "Đang áp dụng…" : "Xác nhận áp dụng"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
