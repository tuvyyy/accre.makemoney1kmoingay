"use client";

import {
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Link2,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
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
  StagedGrantView,
} from "@/lib/otp/google-sheet-sync";
import styles from "./google-sheet.module.css";

type SecretField = "password" | "totp";
type Filter = "all" | "soon" | "expired" | "matched" | "unmatched";

class AdminSessionError extends Error {
  constructor(readonly reason: "reauth" | "expired") {
    super(reason);
  }
}

function rowIssueLabel(grant: StagedGrantView): string | null {
  if (grant.matchStatus === "AMBIGUOUS_NAME") return `Trùng ${grant.ambiguousCount} tên`;
  if (grant.matchStatus === "UNAPPROVED") return "Chưa duyệt";
  if (grant.matchStatus === "INVALID_DATE") return "Sai ngày";
  return null;
}

function grantUsage(g: { startsOn: string | null; endsOn: string | null }, now: number) {
  const start = g.startsOn ? sheetInstant(g.startsOn, false) : null;
  const end = g.endsOn ? sheetInstant(g.endsOn, true) : null;
  if (!start || !end) return null;
  return sheetUsage(start, end, now);
}

function todayVietnamIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function addOneMonthIso(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const nextMonthFirst = new Date(Date.UTC(year, monthIdx + 1, 1));
  const lastDayNextMonth = new Date(
    Date.UTC(nextMonthFirst.getUTCFullYear(), nextMonthFirst.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayNextMonth);
  const y = nextMonthFirst.getUTCFullYear();
  const mo = String(nextMonthFirst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(clampedDay).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

type RowDraft = {
  customerName: string;
  startsOn: string;
  endsOn: string;
  endsOnExplicit?: boolean;
};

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
  const [editingAliasRow, setEditingAliasRow] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [expandedMobAcc, setExpandedMobAcc] = useState<Record<string, boolean>>({});
  const [mobileEditTarget, setMobileEditTarget] = useState<{
    acc: StagedAccountView;
    grant: StagedGrantView;
    rowIdx: number;
    rowKey: string;
    customerName: string;
    startsOn: string;
    endsOn: string;
    endsOnExplicit: boolean;
    customerId: string;
  } | null>(null);
  const [copied, setCopied] = useState<{ key: string; label: string } | null>(null);
  const copyTimer = useRef<number | null>(null);
  const [confirmApply, setConfirmApply] = useState<{ mode: "ALL" | "ONE"; email?: string } | null>(null);
  const [showSetup, setShowSetup] = useState(!initial.hasData);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [authIssue, setAuthIssue] = useState<"reauth" | "expired" | null>(null);
  const pendingAction = useRef<{ key: string; work: () => Promise<void> } | null>(null);
  const syncStampRef = useRef<string>("");

  const hasDirtyDrafts = Object.keys(drafts).length > 0 || mobileEditTarget !== null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => () => {
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
  }, []);

  useEffect(() => {
    if (busy || authIssue || editingAliasRow || hasDirtyDrafts) return;
    let disposed = false;
    let refreshing = false;
    const poll = async () => {
      if (document.visibilityState !== "visible" || refreshing) return;
      refreshing = true;
      try {
        const qs = syncStampRef.current
          ? `?since=${encodeURIComponent(syncStampRef.current)}`
          : "";
        const res = await fetch(`/api/admin/otp/google-sheet${qs}`, { cache: "no-store" });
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
        if (typeof body?.stamp === "string" && body.stamp) {
          syncStampRef.current = body.stamp;
        }
        if (!disposed && !body?.unchanged && body?.data) {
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
    const timer = window.setInterval(onFocus, 3_000);
    return () => {
      disposed = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.clearInterval(timer);
    };
  }, [busy, authIssue, editingAliasRow, hasDirtyDrafts]);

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

  async function mapAlias(sheetCustomerName: string, customerId: string) {
    await run(`alias-${sheetCustomerName}`, async () => {
      const result = await request({
        action: "MAP_ALIAS",
        sheetCustomerName,
        customerId: customerId || null,
      });
      if (result.data) {
        setData(result.data as GoogleSheetStagingView);
        setNow(result.data.now ?? Date.now());
      }
      setEditingAliasRow(null);
      setNotice(result.message || "Đã lưu liên kết khách hàng.");
    });
  }

  function updateRowDraft(
    rowKey: string,
    grant: StagedGrantView,
    patch: Partial<RowDraft>,
  ) {
    setDrafts((prev) => {
      const base: RowDraft = prev[rowKey] ?? {
        customerName: grant.customerName ?? "",
        startsOn: grant.startsOn ?? "",
        endsOn: grant.endsOn ?? "",
      };
      const next: RowDraft = { ...base, ...patch };
      const unchanged =
        next.customerName === (grant.customerName ?? "") &&
        next.startsOn === (grant.startsOn ?? "") &&
        next.endsOn === (grant.endsOn ?? "");
      if (unchanged) {
        const clone = { ...prev };
        delete clone[rowKey];
        return clone;
      }
      return { ...prev, [rowKey]: next };
    });
  }

  function discardRowDraft(rowKey: string) {
    setDrafts((prev) => {
      if (!(rowKey in prev)) return prev;
      const clone = { ...prev };
      delete clone[rowKey];
      return clone;
    });
  }

  async function saveRowEdit(
    acc: StagedAccountView,
    grant: StagedGrantView,
    grantIndex: number,
    rowKey: string,
    override?: Partial<RowDraft>,
  ) {
    const draft = drafts[rowKey];
    const nextName = (override?.customerName ?? draft?.customerName ?? grant.customerName ?? "").trim();
    const nextStart = (override?.startsOn ?? draft?.startsOn ?? grant.startsOn ?? "").trim();
    const nextEnd = (override?.endsOn ?? draft?.endsOn ?? grant.endsOn ?? "").trim();
    const endsOnExplicit = override?.endsOnExplicit ?? draft?.endsOnExplicit ?? false;

    await run(`edit-${rowKey}`, async () => {
      const result = await request({
        action: "UPDATE_GRANT",
        accountEmail: acc.email,
        grantIndex,
        sheetRow: grant.sheetRow,
        customerName: nextName,
        startsOn: nextStart,
        endsOn: nextEnd,
        endsOnExplicit,
      });
      if (result.data) {
        setData(result.data as GoogleSheetStagingView);
        setNow(result.data.now ?? Date.now());
      }
      discardRowDraft(rowKey);
      setNotice(result.message || "Đã lưu thay đổi.");
    });
  }

  async function quickRenewRow(
    acc: StagedAccountView,
    grant: StagedGrantView,
    grantIndex: number,
    rowKey: string,
  ) {
    const today = todayVietnamIso();
    const currentEnd = drafts[rowKey]?.endsOn ?? grant.endsOn ?? "";
    // If expired before today, start from today (or yesterday's end date if just expired yesterday)
    let newStart = today;
    if (currentEnd) {
      if (currentEnd >= today) {
        newStart = currentEnd;
      } else {
        const diffDays = Math.round(
          (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${currentEnd}T00:00:00Z`)) / 86_400_000,
        );
        newStart = diffDays <= 1 ? currentEnd : today;
      }
    }
    const newEnd = addOneMonthIso(newStart);
    await saveRowEdit(acc, grant, grantIndex, rowKey, {
      startsOn: newStart,
      endsOn: newEnd,
      endsOnExplicit: false,
    });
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

  async function toggleStopped(
    acc: StagedAccountView,
    grant: StagedGrantView,
    rowKey: string,
    stopped: boolean,
  ) {
    await run(`stop-${rowKey}`, async () => {
      const result = await request({
        action: "TOGGLE_STOPPED",
        accountEmail: acc.email,
        sheetRow: grant.sheetRow,
        customerName: grant.customerName,
        endsOn: grant.endsOn,
        stopped,
      });
      if (result.data) {
        setData(result.data as GoogleSheetStagingView);
        setNow(result.data.now ?? Date.now());
      }
      setNotice(result.message || (stopped ? "Đã đánh dấu không gia hạn." : "Đã khôi phục theo dõi."));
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

  const unmatchedTotal = data.counts.noPhoneGrants + data.counts.notRegisteredGrants + data.counts.ambiguousGrants;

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
      if (filter === "unmatched") {
        return acc.grants.some((g) =>
          g.matchStatus === "NO_PHONE" || g.matchStatus === "NOT_REGISTERED" || g.matchStatus === "AMBIGUOUS_NAME",
        );
      }
      return acc.grants.some((g) => {
        if (g.stopped) return false;
        const d = grantUsage(g, now);
        return d && (filter === "expired" ? d.remaining === 0 : !d.upcoming && d.remaining > 0 && d.remaining <= 3);
      });
    });
  }, [data.accounts, filter, now, query]);

  const soonCount = useMemo(() => {
    let total = 0;
    for (const acc of data.accounts) {
      for (const g of acc.grants) {
        if (g.stopped) continue;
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
        if (g.stopped) continue;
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
    const statusTextClass =
      acc.status === "ACTIVE"
        ? styles.statusActiveText
        : acc.status === "DEAD"
          ? styles.statusExpiredText
          : styles.statusSoonText;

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
          {(acc.recordedOn || acc.purchasedOn) && (
            <div className={styles.accountDates}>
              <span>Date: <strong>{acc.recordedOn || "—"}</strong></span>
              <span>·</span>
              <span>Mua: <strong>{acc.purchasedOn || "—"}</strong></span>
            </div>
          )}
          <div className={styles.accountTools}>
            <span
              className={`${styles.statusText} ${statusTextClass}`}
              title={acc.existsInLive ? "Acc đã có trên bảng chính" : "Acc mới từ Google Sheet"}
            >
              <span className={styles.statusDot} aria-hidden="true" />
              {statusLabel}
            </span>
            <button
              type="button"
              className={styles.accountApplyBtn}
              disabled={!!busy || (!acc.existsInLive && (!acc.hasTotp || acc.totpInvalid))}
              onClick={() => setConfirmApply({ mode: "ONE", email: acc.email })}
              title="Áp dụng riêng acc này sang bảng chính /admin/otp"
            >
              <UploadCloud size={13} />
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
            <strong className="text-sm text-ink">Kết nối Google Sheets (cách ly an toàn — tự khớp tên với /admin/users)</strong>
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
            Tự động đồng bộ mỗi 5 phút từ tab <strong>{data.sheetName || "GPT PLUS"}</strong> (chỉ lấy <code>ACC SHARE</code>). Hệ thống tự lấy SĐT bằng cách khớp tên khách trên Sheet với tên trong <code>/admin/users</code> — tên nào chưa khớp có thể chọn 1 lần ở cột <strong>SĐT / Khách web</strong> để nhớ vĩnh viễn.
          </p>
        </div>
      )}

      {error && <p role="alert" className={styles.error}>{error}</p>}
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? `Đã sao chép ${copied.label}` : ""}
      </span>

      <div className={`${styles.card} ${styles.desktopOnly}`}>
        {/* Compact Spreadsheet Toolbar */}
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={15} />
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
            <option value="matched">Có trên web ({data.counts.matchedGrants})</option>
            <option value="unmatched">Ghi chú ngoài web ({unmatchedTotal})</option>
            <option value="soon">Sắp hết 1–3 ngày ({soonCount})</option>
            <option value="expired">Đã hết hạn ({expiredCount})</option>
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
            <RefreshCw size={13} className={busy === "refresh" ? "animate-spin" : ""} />
            Tải lại
          </button>

          <div className={styles.toolbarStats}>
            <span><strong>{data.counts.accounts}</strong> acc</span>
            <span>·</span>
            <span><strong>{data.counts.matchedGrants}/{data.counts.totalGrants}</strong> trên web</span>
            {soonCount > 0 && (
              <>
                <span>·</span>
                <span className={styles.soonStat}><strong>{soonCount}</strong> sắp hết</span>
              </>
            )}
            {expiredCount > 0 && (
              <>
                <span>·</span>
                <span className={styles.expiredStat}><strong>{expiredCount}</strong> hết hạn</span>
              </>
            )}
          </div>
        </div>

        {/* Spreadsheet Grid Table */}
        <div className={styles.tableWrap} tabIndex={0} aria-label="Bảng Sheet đồng bộ từ Google Sheets">
          <table className={styles.table}>
            <colgroup>
              {[44, 330, 192, 172, 132, 132, 74, 92, 114].map((width, i) => (
                <col key={i} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {["TT", "Tài Khoản", "Khách (Sheet)", "SĐT / Khách web", "Ngày bắt đầu", "Ngày hết hạn", "Đã dùng", "Còn lại", "Gia hạn"].map(
                  (label, i) => (
                    <th
                      key={label}
                      className={
                        i === 0
                          ? styles.number
                          : i === 1
                            ? styles.account
                            : i >= 4
                              ? styles.centerHeader
                              : ""
                      }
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
                <tbody key={acc.email}>
                  {rows.length > 0 ? (
                    rows.map((grant, rowIdx) => {
                      const rowKey = `${acc.email}-${grant.sheetRow ?? rowIdx}`;
                      const draft = drafts[rowKey];
                      const isDirty = Boolean(draft);
                      const displayName = draft ? draft.customerName : (grant.customerName ?? "");
                      const displayStart = draft ? draft.startsOn : (grant.startsOn ?? "");
                      const displayEnd = draft ? draft.endsOn : (grant.endsOn ?? "");
                      const days = grantUsage({ startsOn: displayStart || null, endsOn: displayEnd || null }, now);
                      const issueLabel = rowIssueLabel(grant);
                      const rowToneClass = isDirty
                        ? styles.rowDirty
                        : grant.stopped
                          ? styles.rowStopped
                          : !days
                            ? ""
                            : days.remaining === 0
                              ? styles.rowExpired
                              : !days.upcoming && days.remaining <= 3
                                ? styles.rowSoon
                                : "";
                      const showPicker =
                        Boolean(grant.customerName) &&
                        (editingAliasRow === rowKey || grant.matchStatus === "AMBIGUOUS_NAME");

                      const onEnterSave = (e: React.KeyboardEvent) => {
                        if (e.key === "Enter" && isDirty && !busy) {
                          e.preventDefault();
                          void saveRowEdit(acc, grant, rowIdx, rowKey);
                        } else if (e.key === "Escape" && isDirty) {
                          e.preventDefault();
                          discardRowDraft(rowKey);
                        }
                      };

                      return (
                        <tr key={rowKey} className={rowToneClass}>
                          {rowIdx === 0 && accountCells(acc, count, index)}
                          <td className={styles.customerFirstCell} style={{ paddingInline: 6 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <input
                                type="text"
                                className={styles.inlineNameInput}
                                aria-label={`Tên khách dòng ${rowIdx + 1} acc ${index + 1}`}
                                value={displayName}
                                placeholder="Tên khách…"
                                disabled={!!busy}
                                onChange={(e) => updateRowDraft(rowKey, grant, { customerName: e.target.value })}
                                onKeyDown={onEnterSave}
                                style={{ flex: 1, minWidth: 0 }}
                              />
                              {issueLabel && (
                                <span className={styles.tagWarnText}>{issueLabel}</span>
                              )}
                            </div>
                          </td>

                          {/* Phone or clean "Ngoài web" note state with on-demand link button */}
                          <td style={{ paddingInline: 8 }}>
                            {showPicker && grant.customerName ? (
                              <div className={styles.pickerRow}>
                                <select
                                  aria-label={`Gán khách web cho ${grant.customerName}`}
                                  value={grant.matchedCustomerId ?? ""}
                                  disabled={!!busy}
                                  onChange={(e) => {
                                    void mapAlias(grant.customerName!, e.target.value);
                                  }}
                                >
                                  <option value="">Chọn khách trên web…</option>
                                  {data.customers.map((c) => (
                                    <option
                                      key={c.id}
                                      value={c.id}
                                      disabled={c.approval_status !== "APPROVED" || !c.is_active}
                                    >
                                      {c.name || c.phone || "Khách"}
                                      {c.phone && c.name !== c.phone ? ` · ${c.phone}` : ""}
                                      {c.approval_status !== "APPROVED" ? " (chưa duyệt)" : !c.is_active ? " (khóa)" : ""}
                                    </option>
                                  ))}
                                </select>
                                {editingAliasRow === rowKey && (
                                  <button
                                    type="button"
                                    className={styles.rowCancelBtn}
                                    aria-label="Hủy chọn lại"
                                    onClick={() => setEditingAliasRow(null)}
                                  >
                                    <X size={12} />
                                  </button>
                                )}
                              </div>
                            ) : grant.phone ? (
                              <div className={styles.phoneCell}>
                                <span
                                  className={styles.phoneMono}
                                  title={grant.matchedCustomerName ? `${grant.matchedCustomerName} · ${grant.phone}` : undefined}
                                >
                                  {grant.phone}
                                </span>
                                {grant.customerName && (
                                  <button
                                    type="button"
                                    className={styles.linkGhostBtn}
                                    title="Đổi khách liên kết trên web"
                                    aria-label={`Đổi khách liên kết cho ${grant.customerName}`}
                                    disabled={!!busy}
                                    onClick={() => setEditingAliasRow(rowKey)}
                                  >
                                    <Link2 size={13} />
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className={styles.phoneCell}>
                                <span className={styles.noteOnlyLabel}>Ngoài web</span>
                                {grant.customerName && (
                                  <button
                                    type="button"
                                    className={styles.linkGhostBtn}
                                    title="Gắn với tài khoản khách trên web (nếu có)"
                                    disabled={!!busy}
                                    onClick={() => setEditingAliasRow(rowKey)}
                                  >
                                    <Link2 size={12} />
                                    Gắn
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          <td style={{ paddingInline: 4 }}>
                            <input
                              type="date"
                              className={styles.inlineDateInput}
                              aria-label={`Ngày bắt đầu ${displayName || rowIdx + 1}`}
                              value={displayStart}
                              disabled={!!busy}
                              onChange={(e) => {
                                const nextStart = e.target.value;
                                updateRowDraft(rowKey, grant, {
                                  startsOn: nextStart,
                                  endsOn: nextStart ? addOneMonthIso(nextStart) : displayEnd,
                                  endsOnExplicit: false,
                                });
                              }}
                              onKeyDown={onEnterSave}
                            />
                          </td>
                          <td style={{ paddingInline: 4 }}>
                            <input
                              type="date"
                              className={`${styles.inlineDateInput} ${styles.inlineDateEnd}`}
                              aria-label={`Ngày hết hạn ${displayName || rowIdx + 1}`}
                              value={displayEnd}
                              disabled={!!busy}
                              onChange={(e) =>
                                updateRowDraft(rowKey, grant, {
                                  endsOn: e.target.value,
                                  endsOnExplicit: true,
                                })
                              }
                              onKeyDown={onEnterSave}
                            />
                          </td>
                          <td className={styles.days}>
                            {days ? `${days.used} ngày` : "—"}
                          </td>
                          <td className={styles.days}>
                            <span
                              className={`${styles.daysLabel} ${
                                grant.stopped
                                  ? styles.stoppedText
                                  : !days
                                    ? ""
                                    : days.upcoming
                                      ? styles.upcomingText
                                      : days.remaining === 0
                                        ? styles.expiredText
                                        : days.remaining <= 3
                                          ? styles.soonText
                                          : styles.activeText
                              }`}
                            >
                              {grant.stopped
                                ? "Đã ngưng"
                                : !days
                                  ? "—"
                                  : days.upcoming
                                    ? "Chưa chạy"
                                    : days.remaining === 0
                                      ? "Hết hạn"
                                      : `${days.remaining} ngày`}
                            </span>
                          </td>
                          <td className={styles.renewColCell}>
                            {isDirty ? (
                              <div className={styles.renewActions}>
                                <button
                                  type="button"
                                  className={styles.rowSaveBtn}
                                  disabled={!!busy}
                                  title="Lưu & đồng bộ ngay sang Google Sheet"
                                  onClick={() => void saveRowEdit(acc, grant, rowIdx, rowKey)}
                                >
                                  {busy === `edit-${rowKey}` ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Check size={12} />
                                  )}
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  className={styles.rowCancelBtn}
                                  disabled={!!busy}
                                  title="Hủy sửa"
                                  aria-label="Hủy sửa"
                                  onClick={() => discardRowDraft(rowKey)}
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ) : grant.stopped ? (
                              <button
                                type="button"
                                className={styles.restoreRowBtn}
                                disabled={!!busy}
                                title="Khôi phục theo dõi dòng khách này"
                                onClick={() => void toggleStopped(acc, grant, rowKey, false)}
                              >
                                {busy === `stop-${rowKey}` ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : (
                                  <>
                                    <RotateCcw size={12} />
                                    Bỏ ngưng
                                  </>
                                )}
                              </button>
                            ) : (
                              <div className={styles.renewActions}>
                                <button
                                  type="button"
                                  className={styles.quickRenewBtn}
                                  disabled={!!busy}
                                  title="Gia hạn nhanh +1 tháng & đồng bộ ngay Google Sheet"
                                  onClick={() => void quickRenewRow(acc, grant, rowIdx, rowKey)}
                                >
                                  {busy === `edit-${rowKey}` ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    "+1T"
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className={styles.stopRowBtn}
                                  disabled={!!busy}
                                  title="Khách không gia hạn (làm mờ dòng này)"
                                  aria-label={`Đánh dấu ${displayName || "khách"} không gia hạn`}
                                  onClick={() => void toggleStopped(acc, grant, rowKey, true)}
                                >
                                  {busy === `stop-${rowKey}` ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Ban size={13} />
                                  )}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      {accountCells(acc, 1, index)}
                      <td colSpan={7} className={styles.emptyCustomer}>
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
                  <td colSpan={9} className={styles.empty}>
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
                {data.realtimeWebhookConfigured && <span className={styles.liveDot} aria-hidden="true" />}
                Tab <strong>{data.sheetName}</strong> · Đồng bộ lúc{" "}
                <strong>{portalDate(data.syncedAt)}</strong>
                {data.realtimeWebhookConfigured && (
                  <> · <strong>Realtime 2 chiều</strong></>
                )}
                {data.pendingEditsCount > 0 && (
                  <> · <strong>{data.pendingEditsCount}</strong> sửa đang đẩy về Sheet</>
                )}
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
      </div>

      {/* Dedicated One-Thumb Mobile Workspace (zero horizontal scroll!) */}
      <div className={styles.mobileOnly}>
        <div className={styles.mobileHeader}>
          <div className={styles.mobileSearchRow}>
            <label className={styles.search}>
              <Search size={16} />
              <input
                aria-label="Tìm nhanh trên điện thoại"
                placeholder="Tìm tên khách, SĐT, email…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={styles.mobileRefreshBtn}
              aria-label="Tải lại bảng đồng bộ"
              disabled={!!busy}
              onClick={() => {
                void run("refresh", async () => {
                  const result = await request();
                  setData(result.data as GoogleSheetStagingView);
                  setNow(result.data.now ?? Date.now());
                });
              }}
            >
              <RefreshCw size={17} className={busy === "refresh" ? "animate-spin" : ""} />
            </button>
          </div>

          <div className={styles.mobileFilterChips}>
            <button
              type="button"
              className={`${styles.mobileChip} ${filter === "all" ? styles.mobileChipActive : ""}`}
              onClick={() => setFilter("all")}
            >
              Tất cả ({data.counts.accounts})
            </button>
            <button
              type="button"
              className={`${styles.mobileChip} ${styles.mobileChipExpired} ${filter === "expired" ? styles.mobileChipActive : ""}`}
              onClick={() => setFilter("expired")}
            >
              Hết hạn ({expiredCount})
            </button>
            <button
              type="button"
              className={`${styles.mobileChip} ${styles.mobileChipSoon} ${filter === "soon" ? styles.mobileChipActive : ""}`}
              onClick={() => setFilter("soon")}
            >
              Sắp hết ({soonCount})
            </button>
            <button
              type="button"
              className={`${styles.mobileChip} ${filter === "matched" ? styles.mobileChipActive : ""}`}
              onClick={() => setFilter("matched")}
            >
              Trên web ({data.counts.matchedGrants})
            </button>
            <button
              type="button"
              className={`${styles.mobileChip} ${filter === "unmatched" ? styles.mobileChipActive : ""}`}
              onClick={() => setFilter("unmatched")}
            >
              Ngoài web ({unmatchedTotal})
            </button>
          </div>
        </div>

        <div className={styles.mobileList}>
          {shown.map((acc, index) => {
            const isEven = index % 2 === 1;
            const isCredOpen = Boolean(expandedMobAcc[acc.email]);
            const statusLabel = acc.status === "ACTIVE" ? "Sống" : acc.status === "DEAD" ? "Đi" : "Tạm dừng";
            const statusTextClass =
              acc.status === "ACTIVE"
                ? styles.statusActiveText
                : acc.status === "DEAD"
                  ? styles.statusExpiredText
                  : styles.statusSoonText;

            // On mobile, when a customer filter is active, show only the matching rows inside each card
            const visibleGrants = acc.grants
              .map((grant, rowIdx) => ({ grant, rowIdx }))
              .filter(({ grant }) => {
                if (filter === "all") return true;
                if (filter === "matched") return grant.matchStatus === "MATCHED";
                if (filter === "unmatched") {
                  return (
                    grant.matchStatus === "NO_PHONE" ||
                    grant.matchStatus === "NOT_REGISTERED" ||
                    grant.matchStatus === "AMBIGUOUS_NAME"
                  );
                }
                if (grant.stopped) return false;
                const d = grantUsage(grant, now);
                if (!d) return false;
                return filter === "expired" ? d.remaining === 0 : !d.upcoming && d.remaining > 0 && d.remaining <= 3;
              });

            const emailCopyKey = `${acc.email}-email`;
            const passKey = `${acc.email}-password`;
            const totpKey = `${acc.email}-totp`;

            return (
              <section
                key={acc.email}
                className={`${styles.mobileAccCard} ${isEven ? styles.mobileAccCardEven : ""}`}
              >
                <div className={styles.mobileAccHeader}>
                  <div className={styles.mobileAccTopRow}>
                    <span className={styles.mobileIndexNum}>{index + 1}.</span>
                    <button
                      type="button"
                      className={styles.mobileEmailBtn}
                      disabled={!!busy}
                      onClick={() => void copyAccount(acc, "email")}
                      title="Chạm để sao chép Email"
                    >
                      <span className={styles.mobileEmailText}>{acc.email}</span>
                      {copied?.key === emailCopyKey ? (
                        <Check size={14} className="shrink-0 text-emerald-600" />
                      ) : (
                        <Copy size={13} className="shrink-0 opacity-50" />
                      )}
                    </button>
                  </div>

                  {(acc.recordedOn || acc.purchasedOn) && (
                    <div className={styles.accountDates} style={{ padding: "0 2px" }}>
                      <span>Date: <strong>{acc.recordedOn || "—"}</strong></span>
                      <span>·</span>
                      <span>Mua: <strong>{acc.purchasedOn || "—"}</strong></span>
                    </div>
                  )}

                  <div className={styles.mobileAccMetaRow}>
                    <span className={`${styles.statusText} ${statusTextClass}`}>
                      <span className={styles.statusDot} aria-hidden="true" />
                      {statusLabel} · {acc.grants.length} khách
                    </span>

                    <button
                      type="button"
                      className={styles.mobileCredToggle}
                      onClick={() =>
                        setExpandedMobAcc((prev) => ({ ...prev, [acc.email]: !prev[acc.email] }))
                      }
                    >
                      <KeyRound size={13} />
                      Pass / 2FA
                      {isCredOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {isCredOpen && (
                  <div className={styles.mobileCredPanel}>
                    {(["password", "totp"] as const).map((field) => {
                      const key = field === "password" ? passKey : totpKey;
                      const label = field === "password" ? "Pass" : "2FA";
                      const configured = field === "password" ? acc.hasPassword : acc.hasTotp;
                      const val = visible[key]
                        ? secrets[acc.email]?.[field] ?? "••••••••"
                        : configured
                          ? "••••••••"
                          : "Chưa có";
                      return (
                        <div key={field} className={styles.mobileCredRow}>
                          <button
                            type="button"
                            className={styles.mobileCredCopy}
                            disabled={!!busy || !configured}
                            onClick={() => void copyAccount(acc, field)}
                          >
                            <span className={styles.credentialLabel}>{label}</span>
                            <span className={styles.credentialValue}>{val}</span>
                            {copied?.key === key ? <Check size={15} className="text-emerald-600" /> : <Copy size={14} className="opacity-50" />}
                          </button>
                          <button
                            type="button"
                            className={styles.mobileEditBtn}
                            style={{ width: 42, padding: 0 }}
                            disabled={!!busy || !configured}
                            aria-label={visible[key] ? `Ẩn ${label}` : `Xem ${label}`}
                            onClick={() => void reveal(acc, field)}
                          >
                            {visible[key] ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      className={styles.accountApplyBtn}
                      style={{ height: 38, marginTop: 2 }}
                      disabled={!!busy || (!acc.existsInLive && (!acc.hasTotp || acc.totpInvalid))}
                      onClick={() => setConfirmApply({ mode: "ONE", email: acc.email })}
                    >
                      <UploadCloud size={15} />
                      Áp dụng acc này lên bảng chính
                    </button>
                  </div>
                )}

                <div className={styles.mobileGrantList}>
                  {visibleGrants.length > 0 ? (
                    visibleGrants.map(({ grant, rowIdx }) => {
                      const rowKey = `${acc.email}-${grant.sheetRow ?? rowIdx}`;
                      const days = grantUsage(grant, now);
                      const isExpired = Boolean(days && days.remaining === 0);
                      const isSoon = Boolean(days && !days.upcoming && days.remaining > 0 && days.remaining <= 3);

                      return (
                        <div
                          key={rowKey}
                          className={`${styles.mobileGrantRow} ${
                            grant.stopped
                              ? styles.mobileGrantStopped
                              : isExpired
                                ? styles.mobileGrantExpired
                                : isSoon
                                  ? styles.mobileGrantSoon
                                  : ""
                          }`}
                        >
                          <div className={styles.mobileGrantTop}>
                            <div className={styles.mobileGrantNameWrap}>
                              <span className={styles.mobileGrantName}>
                                {grant.customerName || grant.matchedCustomerName || "Khách chưa đặt tên"}
                              </span>
                            </div>
                            <span
                              className={`${styles.daysLabel} ${
                                grant.stopped
                                  ? styles.stoppedText
                                  : !days
                                    ? ""
                                    : days.upcoming
                                      ? styles.upcomingText
                                      : isExpired
                                        ? styles.expiredText
                                        : isSoon
                                          ? styles.soonText
                                          : styles.activeText
                              }`}
                            >
                              {grant.stopped
                                ? "Đã ngưng"
                                : !days
                                  ? "—"
                                  : days.upcoming
                                    ? "Chưa chạy"
                                    : isExpired
                                      ? "Hết hạn"
                                      : `${days.remaining} ngày`}
                            </span>
                          </div>

                          <div className={styles.mobileGrantBottom}>
                            <div className={styles.mobileGrantMeta}>
                              <span className={styles.mobileGrantPhone}>
                                {grant.phone || "Ngoài web"}
                              </span>
                              <span className={styles.mobileGrantDates}>
                                {grant.startsOn || "—"} → <strong>{grant.endsOn || "—"}</strong>
                              </span>
                            </div>

                            <div className={styles.mobileGrantActions}>
                              {grant.stopped ? (
                                <button
                                  type="button"
                                  className={styles.mobileEditBtn}
                                  disabled={!!busy}
                                  onClick={() => void toggleStopped(acc, grant, rowKey, false)}
                                >
                                  {busy === `stop-${rowKey}` ? (
                                    <Loader2 size={13} className="animate-spin" />
                                  ) : (
                                    <RotateCcw size={13} />
                                  )}
                                  Bỏ ngưng
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className={styles.mobileEditBtn}
                                    disabled={!!busy}
                                    onClick={() =>
                                      setMobileEditTarget({
                                        acc,
                                        grant,
                                        rowIdx,
                                        rowKey,
                                        customerName: grant.customerName ?? "",
                                        startsOn: grant.startsOn ?? "",
                                        endsOn: grant.endsOn ?? "",
                                        endsOnExplicit: false,
                                        customerId: grant.matchedCustomerId ?? "",
                                      })
                                    }
                                  >
                                    <Pencil size={13} />
                                    Sửa
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.mobileRenewBtn}
                                    disabled={!!busy}
                                    onClick={() => void quickRenewRow(acc, grant, rowIdx, rowKey)}
                                  >
                                    {busy === `edit-${rowKey}` ? (
                                      <Loader2 size={14} className="animate-spin" />
                                    ) : (
                                      "+1T"
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.mobileStopBtn}
                                    disabled={!!busy}
                                    aria-label="Không gia hạn"
                                    title="Không gia hạn (làm mờ)"
                                    onClick={() => void toggleStopped(acc, grant, rowKey, true)}
                                  >
                                    {busy === `stop-${rowKey}` ? (
                                      <Loader2 size={14} className="animate-spin" />
                                    ) : (
                                      <Ban size={15} />
                                    )}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className={styles.emptyCustomer}>Không có dòng khách nào khớp bộ lọc.</div>
                  )}
                </div>
              </section>
            );
          })}

          {!shown.length && (
            <div className={styles.mobileFooterNote} style={{ textAlign: "center", padding: 24 }}>
              {data.hasData
                ? "Không có tài khoản hoặc khách nào khớp bộ lọc."
                : "Chưa có dữ liệu đồng bộ từ Google Sheets."}
            </div>
          )}
        </div>

        <div className={styles.mobileFooterNote}>
          {data.hasData ? (
            <>
              {data.realtimeWebhookConfigured && <span className={styles.liveDot} aria-hidden="true" />}
              Tab <strong>{data.sheetName}</strong> · Đồng bộ lúc <strong>{portalDate(data.syncedAt)}</strong>
              {data.realtimeWebhookConfigured ? " · Realtime 2 chiều" : ""}
            </>
          ) : (
            "Đang chờ lần đồng bộ đầu tiên từ Google Sheets."
          )}
        </div>
      </div>

      {/* Mobile Bottom-Sheet Customer Editor */}
      {mobileEditTarget && (
        <div className="fixed inset-0 z-[125] flex items-end justify-center bg-slate-950/60 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Đóng hộp thoại sửa"
            disabled={!!busy}
            onClick={() => setMobileEditTarget(null)}
            className="fixed inset-0 cursor-default"
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-lg rounded-t-2xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">Chỉnh sửa dòng khách</h3>
                <p className="truncate font-mono text-xs text-slate-500">{mobileEditTarget.acc.email}</p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                disabled={!!busy}
                onClick={() => setMobileEditTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-600">Tên khách trên Sheet</span>
                <input
                  type="text"
                  value={mobileEditTarget.customerName}
                  onChange={(e) =>
                    setMobileEditTarget((prev) => (prev ? { ...prev, customerName: e.target.value } : null))
                  }
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[16px] font-semibold text-slate-900 outline-none focus:border-emerald-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-600">Ngày bắt đầu</span>
                  <input
                    type="date"
                    value={mobileEditTarget.startsOn}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setMobileEditTarget((prev) =>
                        prev
                          ? {
                              ...prev,
                              startsOn: nextStart,
                              endsOn: nextStart ? addOneMonthIso(nextStart) : prev.endsOn,
                              endsOnExplicit: false,
                            }
                          : null,
                      );
                    }}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-[16px] text-slate-900 outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-600">Ngày hết hạn</span>
                  <input
                    type="date"
                    value={mobileEditTarget.endsOn}
                    onChange={(e) =>
                      setMobileEditTarget((prev) =>
                        prev ? { ...prev, endsOn: e.target.value, endsOnExplicit: true } : null,
                      )
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-[16px] font-bold text-slate-900 outline-none focus:border-emerald-500"
                  />
                </label>
              </div>

              {mobileEditTarget.grant.customerName && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-600">Gắn tài khoản web (không bắt buộc)</span>
                  <select
                    value={mobileEditTarget.customerId}
                    onChange={(e) =>
                      setMobileEditTarget((prev) => (prev ? { ...prev, customerId: e.target.value } : null))
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-[16px] text-slate-900 outline-none focus:border-emerald-500"
                  >
                    <option value="">Chỉ lưu nhắc hạn (ngoài web)</option>
                    {data.customers.map((c) => (
                      <option
                        key={c.id}
                        value={c.id}
                        disabled={c.approval_status !== "APPROVED" || !c.is_active}
                      >
                        {c.name || c.phone || "Khách"}
                        {c.phone && c.name !== c.phone ? ` · ${c.phone}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={!!busy}
                onClick={() => setMobileEditTarget(null)}
                className="h-12 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  const target = mobileEditTarget;
                  void (async () => {
                    const aliasChanged =
                      target.grant.customerName &&
                      target.customerId !== (target.grant.matchedCustomerId ?? "");
                    const rowChanged =
                      target.customerName.trim() !== (target.grant.customerName ?? "") ||
                      target.startsOn !== (target.grant.startsOn ?? "") ||
                      target.endsOn !== (target.grant.endsOn ?? "");
                    if (rowChanged) {
                      await saveRowEdit(target.acc, target.grant, target.rowIdx, target.rowKey, {
                        customerName: target.customerName,
                        startsOn: target.startsOn,
                        endsOn: target.endsOn,
                        endsOnExplicit: target.endsOnExplicit,
                      });
                    }
                    if (aliasChanged && target.grant.customerName) {
                      await mapAlias(target.grant.customerName, target.customerId);
                    }
                    setMobileEditTarget(null);
                  })();
                }}
                className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-xs disabled:opacity-50"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                Lưu & đồng bộ
              </button>
            </div>
          </div>
        </div>
      )}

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
              Hệ thống sẽ cập nhật acc SHARE và gắn gói OTP cho tất cả các dòng khách <strong>đã khớp tên / SĐT / đã nhớ</strong> sang bảng quản lý chính (<code className="font-mono">/admin/otp</code>). Các dòng chưa khớp được bỏ qua và <strong>không xóa</strong> gói cũ đang chạy.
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
