"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff, Pencil, Plus, RefreshCw, Save, Search, Trash2, X } from "lucide-react";
import { csrfHeader } from "@/lib/client/csrf";
import { sheetDate, sheetInstant, sheetUsage } from "@/lib/otp/sheet-policy";
import { AdminOtpTabs } from "./AdminOtpTabs";
import { AdminSessionDialog } from "./AdminSessionDialog";
import type { OtpSheetAccount, OtpSheetData, OtpSheetGrant } from "@/types/otp-sheet";
import styles from "./otp-sheet.module.css";

type AccountDraft = { email: string; accountType: string; recordedOn: string; purchasedOn: string; password?: string; totp?: string };
type GrantDraft = { accountId: string; customerId: string; startsOn: string; endsOn: string };
type SecretField = "password" | "totp";
type DeleteTarget = { id: string; accountId: string; email: string; customer: string };
class AdminSessionError extends Error {
  constructor(readonly reason: "reauth" | "expired") { super(reason); }
}
const temporary = (id: string) => id.startsWith("new-");
const accountValues = (a: OtpSheetAccount): AccountDraft => ({ email: a.email, accountType: a.account_type, recordedOn: a.recorded_on, purchasedOn: a.purchased_on || "" });
const grantValues = (g: OtpSheetGrant): GrantDraft => ({ accountId: g.account_id, customerId: g.customer_id, startsOn: sheetDate(g.assigned_at), endsOn: sheetDate(g.expires_at) });

export function AdminOtpSheet({ initial, localPreview: _localPreview = false }: { initial: OtpSheetData; localPreview?: boolean }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(initial.now);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [accountDrafts, setAccountDrafts] = useState<Record<string, AccountDraft>>({});
  const [grantDrafts, setGrantDrafts] = useState<Record<string, GrantDraft>>({});
  const [newAccounts, setNewAccounts] = useState<string[]>([]);
  const [newGrants, setNewGrants] = useState<Record<string, string[]>>({});
  const [secrets, setSecrets] = useState<Record<string, Partial<Record<SecretField, string>>>>({});
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [editingAccounts, setEditingAccounts] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<{ key: string; label: string } | null>(null);
  const copyTimer = useRef<number | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [authIssue, setAuthIssue] = useState<"reauth" | "expired" | null>(null);
  const pendingAction = useRef<{ key: string; work: () => Promise<void> } | null>(null);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => () => { if (copyTimer.current) window.clearTimeout(copyTimer.current); }, []);
  useEffect(() => {
    const dialog = deleteDialog.current;
    if (deleteTarget && dialog && !dialog.open) dialog.showModal();
    else if (!deleteTarget && dialog?.open) dialog.close();
  }, [deleteTarget]);

  async function request(body?: unknown) {
    const response = await fetch("/api/admin/otp/sheet", body ? {
      method: "POST", headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") }, body: JSON.stringify(body),
    } : { cache: "no-store" });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) throw new AdminSessionError("expired");
    if (result.code === "REAUTH_REQUIRED") throw new AdminSessionError("reauth");
    if (!response.ok) throw new Error(result.message || "Chưa thực hiện được thao tác.");
    return result;
  }
  async function run(key: string, work: () => Promise<void>) {
    setBusy(key); setError(""); setNotice("");
    try { await work(); } catch (err) {
      if (err instanceof AdminSessionError) {
        pendingAction.current = { key, work };
        setSecrets({}); setVisible({}); setCopied(null);
        setAuthIssue(err.reason);
      } else setError(err instanceof Error ? err.message : "Lỗi kết nối.");
    }
    finally { setBusy(""); }
  }
  function editAccount(a: OtpSheetAccount, update: Partial<AccountDraft>) {
    setAccountDrafts(prev => ({ ...prev, [a.id]: { ...(prev[a.id] || accountValues(a)), ...update } }));
  }
  function addAccount() {
    const id = `new-${crypto.randomUUID()}`, today = sheetDate(new Date(now).toISOString());
    setAccountDrafts(prev => ({ ...prev, [id]: { email: "", accountType: "ACC SHARE", recordedOn: today, purchasedOn: today } }));
    setNewAccounts(prev => [...prev, id]); setQuery(""); setFilter("all");
  }
  function addGrant(accountId: string) {
    const id = `new-${crypto.randomUUID()}`;
    setGrantDrafts(prev => ({ ...prev, [id]: { accountId, customerId: "", startsOn: sheetDate(new Date(now).toISOString()), endsOn: sheetDate(new Date(now + 30 * 86400000).toISOString()) } }));
    setNewGrants(prev => ({ ...prev, [accountId]: [...(prev[accountId] || []), id] }));
  }
  function discardAccount(id: string) {
    setAccountDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });
    setNewAccounts(prev => prev.filter(key => key !== id));
    setEditingAccounts(prev => { const next = { ...prev }; delete next[id]; return next; });
    setVisible(prev => ({ ...prev, [`${id}-password`]: false, [`${id}-totp`]: false }));
  }
  function discardGrant(id: string, accountId: string) {
    setGrantDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });
    setNewGrants(prev => ({ ...prev, [accountId]: (prev[accountId] || []).filter(key => key !== id) }));
  }
  async function saveAccount(a: OtpSheetAccount) {
    await run(`account-${a.id}`, async () => {
      const result = await request({ action: "SAVE_ACCOUNT", ...accountDrafts[a.id], id: temporary(a.id) ? undefined : a.id });
      setData(result.data); setNow(result.data.now); discardAccount(a.id);
      setSecrets(prev => { const next = { ...prev }; delete next[a.id]; return next; });
      setNotice("Đã lưu tài khoản.");
    });
  }
  async function saveGrant(id: string, accountId: string) {
    await run(`grant-${id}`, async () => {
      const result = await request({ action: "SAVE_GRANT", ...grantDrafts[id], id: temporary(id) ? undefined : id });
      setData(result.data); setNow(result.data.now); discardGrant(id, accountId); setNotice("Đã lưu khách và hạn sử dụng. Trang OTP của khách dùng cùng hạn này.");
    });
  }
  async function deleteGrant() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    await run(`delete-${target.id}`, async () => {
      const result = await request({ action: "DELETE_GRANT", id: target.id, accountId: target.accountId });
      setData(result.data); setNow(result.data.now); discardGrant(target.id, target.accountId);
      setDeleteTarget(null);
      setNotice(`Đã xóa ${target.customer} khỏi acc ${target.email}. Khách không còn quyền lấy OTP của acc này.`);
      window.requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`tbody[data-account-id="${target.accountId}"] button[aria-label="Thêm dòng khách"]`)?.focus());
    });
  }
  async function secretValue(a: OtpSheetAccount, field: SecretField): Promise<string> {
    const drafted = accountDrafts[a.id]?.[field];
    if (drafted !== undefined) return drafted;
    const configured = field === "password" ? a.password_configured : a.totp_configured;
    if (temporary(a.id) || !configured) return "";
    const result = await request({ action: "REVEAL", id: a.id, field });
    setSecrets(prev => ({ ...prev, [a.id]: { ...prev[a.id], [field]: result.value } }));
    return result.value;
  }
  async function reveal(a: OtpSheetAccount, field: SecretField) {
    const key = `${a.id}-${field}`;
    if (visible[key]) { setVisible(prev => ({ ...prev, [key]: false })); return; }
    await run(key, async () => {
      await secretValue(a, field);
      setVisible(prev => ({ ...prev, [key]: true }));
    });
  }
  async function copyAccount(a: OtpSheetAccount, field: "email" | SecretField) {
    const key = `${a.id}-${field}`;
    const label = field === "email" ? "Email" : field === "password" ? "Pass" : "2FA";
    setCopied(null);
    await run(`copy-${key}`, async () => {
      const value = field === "email" ? a.email : await secretValue(a, field);
      try { await navigator.clipboard.writeText(value); }
      catch { throw new Error("Chưa sao chép được. Vui lòng thử lại hoặc bấm mắt để xem và sao chép thủ công."); }
      setCopied({ key, label });
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(null), 2000);
    });
  }

  const accounts: OtpSheetAccount[] = [...data.accounts, ...newAccounts.map(id => ({ id, email: "", status: "ACTIVE" as const, account_type: "ACC SHARE", recorded_on: "", purchased_on: null, password_configured: false, totp_configured: false }))];
  const shown = accounts.filter(a => {
    if (temporary(a.id)) return true;
    if (a.status !== "ACTIVE") return false;
    const grants = data.grants.filter(g => g.account_id === a.id);
    const people = grants.map(g => data.customers.find(c => c.id === g.customer_id)).flatMap(c => c ? [c.name, c.phone, c.email] : []).join(" ");
    if (!`${a.email} ${a.account_type} ${people}`.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi"))) return false;
    return filter === "all" || grants.some(g => {
      const days = sheetUsage(g.assigned_at, g.expires_at, now);
      return days && (filter === "expired" ? days.remaining === 0 : !days.upcoming && days.remaining > 0 && days.remaining <= 3);
    });
  });
  const activeAccountIds = new Set(data.accounts.filter(a => a.status === "ACTIVE").map(a => a.id));
  const soon = data.grants.filter(g => { const d = sheetUsage(g.assigned_at, g.expires_at, now); return activeAccountIds.has(g.account_id) && d && !d.upcoming && d.remaining > 0 && d.remaining <= 3; }).length;
  const unsaved = Object.keys(accountDrafts).length + Object.keys(grantDrafts).length;

  useEffect(() => {
    if (busy || unsaved || authIssue) return;
    let disposed = false;
    let refreshing = false;
    const sync = async () => {
      if (document.visibilityState !== "visible" || refreshing) return;
      refreshing = true;
      try {
        const response = await fetch("/api/admin/otp/sheet", { cache: "no-store" });
        if (response.status === 401) {
          if (!disposed) { setSecrets({}); setVisible({}); setCopied(null); setAuthIssue("expired"); }
          return;
        }
        if (!response.ok) return;
        const result = await response.json();
        if (!disposed) { setData(result.data); setNow(result.data.now); }
      } catch { /* Keep the current sheet when a background read fails. */ }
      finally { refreshing = false; }
    };
    const refresh = () => { void sync(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      disposed = true;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [busy, unsaved, authIssue]);

  function secretCell(a: OtpSheetAccount, field: SecretField, index: number) {
    const key = `${a.id}-${field}`, label = `${field === "password" ? "Pass" : "2FA"} acc ${index + 1}`;
    const configured = field === "password" ? a.password_configured : a.totp_configured;
    return <div className={styles.secretCell}>
      <input aria-label={label} type={visible[key] ? "text" : "password"} autoComplete="new-password" spellCheck={false}
        value={accountDrafts[a.id]?.[field] ?? secrets[a.id]?.[field] ?? ""}
        placeholder={configured ? "••••••••" : "Chưa có"} onChange={e => editAccount(a, { [field]: e.target.value })} />
      <button type="button" title={visible[key] ? `Ẩn ${label}` : `Xem ${label}`} aria-label={visible[key] ? `Ẩn ${label}` : `Xem ${label}`} disabled={!!busy} onClick={() => { void reveal(a, field); }}>
        {visible[key] ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>;
  }
  function accountCells(a: OtpSheetAccount, rowSpan: number, index: number) {
    const d = accountDrafts[a.id] || accountValues(a), dirty = Boolean(accountDrafts[a.id]);
    const editing = temporary(a.id) || editingAccounts[a.id];
    const copyLine = (field: "email" | SecretField, label: string) => {
      const configured = field === "email" || (field === "password" ? a.password_configured : a.totp_configured);
      const key = `${a.id}-${field}`;
      const value = field === "email" ? a.email : visible[key] ? secrets[a.id]?.[field] ?? "••••••••" : configured ? "••••••••" : "Chưa có";
      return <div className={styles.credentialLine} key={field}>
        <button type="button" className={`${styles.copyLine} ${copied?.key === key ? styles.copied : ""}`} aria-label={`Sao chép ${label} acc ${index + 1}`} title={`Bấm để sao chép ${label}`} disabled={!!busy || !configured} onClick={() => { void copyAccount(a, field); }}>
          <span className={styles.credentialLabel}>{label}</span><span className={styles.credentialValue}>{value}</span>
          {copied?.key === key && <Check size={16} aria-hidden="true" />}
        </button>
        {field !== "email" && <button type="button" className={styles.viewSecret} disabled={!!busy || !configured} title={visible[key] ? `Ẩn ${label}` : `Xem ${label}`} aria-label={`${visible[key] ? "Ẩn" : "Xem"} ${label} acc ${index + 1}`} onClick={() => { void reveal(a, field); }}>
          {visible[key] ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>}
      </div>;
    };
    return <>
      <td rowSpan={rowSpan} className={styles.number}>{index + 1}</td>
      <td rowSpan={rowSpan} className={styles.account}>
        <div className={styles.credentials}>
          {editing ? <>
            <div className={styles.credentialEditRow}><span className={styles.credentialLabel}>Email</span><input autoFocus aria-label={`Email acc ${index + 1}`} type="email" value={d.email} placeholder="email@..." onChange={e => editAccount(a, { email: e.target.value })} /></div>
            <div className={styles.credentialEditRow}><span className={styles.credentialLabel}>Pass</span>{secretCell(a, "password", index)}</div>
            <div className={styles.credentialEditRow}><span className={styles.credentialLabel}>2FA</span>{secretCell(a, "totp", index)}</div>
          </> : <>{copyLine("email", "Email")}{copyLine("password", "Pass")}{copyLine("totp", "2FA")}</>}
        </div>
        {editing && <div className={styles.rowActions}>
          <button disabled={!!busy || !dirty} className={styles.save} onClick={() => { void saveAccount(a); }}><Save size={16} />{busy === `account-${a.id}` ? "Đang lưu…" : "Lưu acc"}</button>
          <button disabled={!!busy} onClick={() => discardAccount(a.id)} aria-label={`Hủy sửa acc ${index + 1}`}><X size={16} /></button>
        </div>}
        {!temporary(a.id) && <div className={styles.accountTools}>
          <button type="button" disabled={!!busy || a.status !== "ACTIVE"} title={a.status !== "ACTIVE" ? "Chỉ thêm khách vào acc đang hoạt động" : undefined} onClick={() => addGrant(a.id)} aria-label="Thêm dòng khách"><Plus size={16} />Thêm khách</button>
          <button type="button" title="Sửa tài khoản" aria-label={`Sửa tài khoản acc ${index + 1}`} disabled={!!busy || !!editing} onClick={() => setEditingAccounts(prev => ({ ...prev, [a.id]: true }))}><Pencil size={16} />Chỉnh sửa</button>
        </div>}
      </td>
    </>;
  }
  function grantCells(id: string, a: OtpSheetAccount, stored?: OtpSheetGrant) {
    const d = grantDrafts[id] || (stored ? grantValues(stored) : undefined);
    if (!d) return null;
    const update = (values: Partial<GrantDraft>) => setGrantDrafts(prev => ({ ...prev, [id]: { ...(prev[id] || d), ...values } }));
    const dirty = Boolean(grantDrafts[id]);
    const start = stored && !dirty ? stored.assigned_at : sheetInstant(d.startsOn);
    const end = stored && !dirty ? stored.expires_at : sheetInstant(d.endsOn, true);
    const days = start && end ? sheetUsage(start, end, now) : null;
    return <>
      <td><div className={styles.customerCell}><select aria-label={`Khách của ${a.email || "acc mới"} dòng ${id}`} value={d.customerId} disabled={a.status !== "ACTIVE"} onChange={e => update({ customerId: e.target.value })}>
        <option value="">Chọn khách…</option>
        {data.customers.map(c => <option key={c.id} value={c.id} disabled={c.approval_status !== "APPROVED" || !c.is_active}>{c.name || c.phone || c.email}{c.phone && c.name !== c.phone ? ` · ${c.phone}` : ""}{c.approval_status !== "APPROVED" ? " (chưa duyệt)" : !c.is_active ? " (đã khóa)" : ""}</option>)}
      </select>
        {stored && <button type="button" className={styles.removeCustomer} title="Xóa khách khỏi acc" aria-label={`Xóa khách khỏi acc, dòng ${id}`} disabled={!!busy}
          onClick={() => {
            const customer = data.customers.find(c => c.id === stored.customer_id);
            const label = customer?.name || customer?.phone || customer?.email || "Khách";
            setError("");
            setDeleteTarget({ id, accountId: a.id, email: a.email, customer: customer?.phone && customer.phone !== label ? `${label} · ${customer.phone}` : label });
          }}><Trash2 size={16} aria-hidden="true" /></button>}
      </div>
        {dirty && <div className={styles.rowActions}>
          <button className={styles.save} disabled={!!busy || !d.customerId || a.status !== "ACTIVE"} onClick={() => { void saveGrant(id, a.id); }}>{busy === `grant-${id}` ? "Đang lưu…" : "Lưu"}</button>
          <button disabled={!!busy} onClick={() => discardGrant(id, a.id)} aria-label={`Hủy sửa dòng ${id}`}><X size={16} /></button>
        </div>}
      </td>
      <td><input aria-label={`Ngày bắt đầu dòng ${id}`} type="date" value={d.startsOn} disabled={a.status !== "ACTIVE"} onChange={e => update({ startsOn: e.target.value })} /></td>
      <td><input aria-label={`Ngày hết hạn dòng ${id}`} type="date" value={d.endsOn} disabled={a.status !== "ACTIVE"} onChange={e => update({ endsOn: e.target.value })} /></td>
      <td className={styles.days}>{days ? `${days.used} ngày` : "—"}</td>
      <td className={styles.days}><span className={!days ? "" : days.upcoming ? styles.upcoming : days.remaining === 0 ? styles.expired : days.remaining <= 3 ? styles.soon : styles.active}>{days ? days.upcoming ? "Chưa bắt đầu" : `${days.remaining} ngày` : "—"}</span></td>
    </>;
  }

  return <div className={styles.sheet}>
    <h2 className="sr-only">Tài khoản & khách sử dụng</h2>
    <AdminOtpTabs
      actions={
        <button
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white shadow-2xs hover:bg-emerald-800 transition disabled:opacity-50 cursor-pointer"
          onClick={addAccount}
          disabled={!!busy}
        >
          <Plus size={15} />
          <span className="sm:hidden">Thêm acc</span><span className="hidden sm:inline">Thêm hàng acc</span>
        </button>
      }
    />
    <div className={styles.toolbar}>
      <label className={styles.search}><Search size={16} /><input aria-label="Tìm trong bảng 2FA" placeholder="Tìm email, tên khách, SĐT…" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <select aria-label="Lọc hạn sử dụng" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Tất cả hạn dùng</option><option value="soon">Còn 1–3 ngày</option><option value="expired">Đã hết hạn</option></select>
      <button disabled={!!busy} onClick={() => { void run("refresh", async () => { const result = await request(); setData(result.data); setNow(result.data.now); }); }}><RefreshCw size={14} />Tải lại</button>
      <div className={styles.toolbarStats}>
        {_localPreview && <span className={styles.soonBadge}>LOCAL</span>}
        <span><strong>{activeAccountIds.size}</strong> acc</span>
        <span><strong>{data.grants.length}</strong> lượt cấp</span>
        {soon > 0 && <span className={styles.soonBadge}><strong>{soon}</strong> sắp hết hạn</span>}
        {unsaved > 0 && <span className={styles.unsavedBadge}>{unsaved} chưa lưu</span>}
      </div>
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    <span role="status" aria-live="polite" className="sr-only">{copied ? `Đã sao chép ${copied.label}` : ""}</span>
    <div className={styles.tableWrap} tabIndex={0} aria-label="Bảng quản lý 2FA, cuộn ngang để xem các cột">
      <table className={styles.table}>
        <colgroup>{[44, 380, 250, 150, 150, 95, 115].map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
        <thead><tr>{["TT", "Tài Khoản", "Khách", "Ngày bắt đầu", "Ngày hết hạn", "Đã dùng", "Còn lại"].map((label, i) => <th key={label} className={i === 0 ? styles.number : i === 1 ? styles.account : ""}>{label}</th>)}</tr></thead>
        {shown.map((a, index) => {
          const rows = [...data.grants.filter(g => g.account_id === a.id).map(g => ({ id: g.id, stored: g })), ...(newGrants[a.id] || []).map(id => ({ id, stored: undefined }))];
          const count = Math.max(1, rows.length);
          return <tbody key={a.id} data-account-id={a.id} className={temporary(a.id) ? styles.newGroup : ""}>
            {rows.length ? rows.map((row, i) => <tr key={row.id} data-grant-id={row.id}>{i === 0 && accountCells(a, count, index)}{grantCells(row.id, a, row.stored)}</tr>)
              : <tr>{accountCells(a, 1, index)}<td colSpan={5} className={styles.emptyCustomer}>{temporary(a.id) ? "Lưu acc trước, rồi bấm Thêm khách để thêm dòng." : "Chưa gắn khách. Bấm Thêm khách bên dưới tài khoản để thêm dòng."}</td></tr>}
          </tbody>;
        })}
        {!shown.length && <tbody><tr><td colSpan={7} className={styles.empty}>Không có tài khoản đang hoạt động phù hợp. Thử đổi từ khóa hoặc bộ lọc hạn dùng.</td></tr></tbody>}
      </table>
    </div>
    <div className={styles.bottom}><button onClick={addAccount} disabled={!!busy}><Plus size={16} />Thêm hàng acc</button></div>
    {authIssue && <AdminSessionDialog reason={authIssue}
      onClose={() => { setAuthIssue(null); pendingAction.current = null; }}
      onExpired={() => { setAuthIssue("expired"); pendingAction.current = null; }}
      onVerified={async () => {
        const pending = pendingAction.current;
        pendingAction.current = null; setAuthIssue(null);
        if (pending) await run(pending.key, pending.work);
      }} />}
    <dialog ref={deleteDialog} className={styles.deleteDialog} aria-labelledby="otp-sheet-delete-title" aria-describedby="otp-sheet-delete-description"
      onCancel={event => { if (busy) event.preventDefault(); else setDeleteTarget(null); }}>
      <div className={styles.deleteDialogContent}>
        <div className={styles.deleteIcon}><Trash2 size={20} aria-hidden="true" /></div>
        <h3 id="otp-sheet-delete-title">Xóa khách khỏi acc?</h3>
        <p id="otp-sheet-delete-description"><strong>{deleteTarget?.customer}</strong> sẽ không còn quyền lấy OTP của <strong>{deleteTarget?.email}</strong>. Tài khoản khách và lịch sử sử dụng vẫn được giữ.</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.deleteDialogActions}>
          <button autoFocus type="button" disabled={!!busy} onClick={() => setDeleteTarget(null)}>Hủy</button>
          <button type="button" className={styles.confirmDelete} disabled={!!busy} onClick={() => { void deleteGrant(); }}>{busy ? "Đang xóa…" : "Xóa khỏi acc"}</button>
        </div>
      </div>
    </dialog>
  </div>;
}
