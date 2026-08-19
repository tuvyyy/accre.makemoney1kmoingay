"use client";

import {
  Ban, Check, ChevronLeft, ChevronRight, CircleAlert, Copy, EllipsisVertical,
  ExternalLink, Eye, EyeOff, LoaderCircle, PackagePlus, Pencil, RotateCcw,
  Search, ShieldAlert, Trash2, X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import type {
  InventoryImportResult, InventoryItemStatus, ProductInventoryItem,
  ProductInventoryReveal, ProductInventoryStats,
} from "@/types";

type InventoryPage = {
  items: ProductInventoryItem[];
  page: number;
  pageSize: number;
  stats: ProductInventoryStats;
  total: number;
};

type DialogState =
  | { kind: "DETAIL"; item: ProductInventoryItem }
  | { kind: "EDIT"; item: ProductInventoryItem }
  | { kind: "DELETE"; item: ProductInventoryItem }
  | { kind: "ISSUE"; item: ProductInventoryItem }
  | null;

type ApiPayload<T = unknown> = { ok?: boolean; code?: string; message?: string; data?: T };

const EMPTY_STATS: ProductInventoryStats = { available: 0, reserved: 0, delivered: 0, disabled: 0, total: 0 };
const STATUS_LABELS: Record<InventoryItemStatus, string> = {
  AVAILABLE: "Sẵn sàng", RESERVED: "Đang giữ", DELIVERED: "Đã giao", DISABLED: "Tạm khóa",
};
const STATUS_CLASSES: Record<InventoryItemStatus, string> = {
  AVAILABLE: "bg-emerald-50 text-emerald-700",
  RESERVED: "bg-amber-50 text-amber-700",
  DELIVERED: "bg-blue-50 text-blue-700",
  DISABLED: "bg-slate-100 text-slate-600",
};

function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN");
}

function MenuButton({ children, danger = false, icon, onClick }: {
  children: React.ReactNode;
  danger?: boolean;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return <button className={`flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-sm font-medium ${danger ? "text-red-700 hover:bg-red-50" : "text-slate-700 hover:bg-slate-50"}`} onClick={onClick} type="button">{icon}{children}</button>;
}

export function ProductInventoryManager({ onClose, productId, productName }: {
  onClose: () => void;
  productId: string;
  productName: string;
}) {
  const [data, setData] = useState<InventoryPage>({ items: [], page: 1, pageSize: 30, stats: EMPTY_STATS, total: 0 });
  const [content, setContent] = useState("");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<InventoryItemStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [editContent, setEditContent] = useState("");
  const [reveal, setReveal] = useState<ProductInventoryReveal | null>(null);
  const [revealVisible, setRevealVisible] = useState(false);
  const [issueType, setIssueType] = useState<"CREDENTIAL_INVALID" | "WRONG_DELIVERY">("CREDENTIAL_INVALID");
  const [issueReason, setIssueReason] = useState("");
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthToken, setReauthToken] = useState("");
  const requestSequence = useRef(0);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (page = 1, nextQuery = query, nextStatus = status) => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "30" });
      if (nextQuery) params.set("q", nextQuery);
      if (nextStatus) params.set("status", nextStatus);
      const response = await fetch(`/api/admin/products/${productId}/inventory?${params}`, { cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as ApiPayload<InventoryPage>;
      if (!response.ok || !payload.data) throw new Error(payload.message ?? "Không thể tải kho");
      if (requestSequence.current === sequence) setData(payload.data);
    } catch (error) {
      if (requestSequence.current === sequence) {
        setMessage({ tone: "error", text: error instanceof Error ? error.message : "Không thể tải kho" });
      }
    } finally {
      if (requestSequence.current === sequence) setLoading(false);
    }
  }, [productId, query, status]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(queryInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(1), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => () => {
    if (revealTimer.current) clearTimeout(revealTimer.current);
  }, []);

  function clearSensitive() {
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = null;
    setReveal(null);
    setRevealVisible(false);
    setEditContent("");
    setReauthPassword("");
    setReauthToken("");
    setNeedsReauth(false);
  }

  function closeDialog() {
    clearSensitive();
    setIssueReason("");
    setDialog(null);
  }

  async function importItems() {
    if (!content.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/products/${productId}/inventory`, {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ content }),
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload<InventoryImportResult>;
      if (!response.ok && !payload.data) throw new Error(payload.message ?? "Không thể nhập kho");
      const result = payload.data!;
      const errors = result.errors.length ? ` · ${result.errors.length} dòng lỗi` : "";
      setMessage({ tone: result.imported ? "success" : "error", text: `Đã thêm ${result.imported} tài khoản${errors}.` });
      if (result.imported) { setContent(""); await load(1); }
      if (result.errors.length) {
        setMessage({ tone: result.imported ? "success" : "error", text: `Đã thêm ${result.imported}. ${result.errors.slice(0, 5).map((item) => `Dòng ${item.line}: ${item.message}`).join("; ")}` });
      }
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Không thể nhập kho" });
    } finally { setBusy(false); }
  }

  async function patchItem(item: ProductInventoryItem, action: "DISABLE" | "ENABLE" | "UPDATE") {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/products/${productId}/inventory/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ action, ...(action === "UPDATE" ? { content: editContent } : {}) }),
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload;
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        return false;
      }
      if (!response.ok) throw new Error(payload.message ?? "Không thể cập nhật mục kho");
      setMessage({ tone: "success", text: action === "ENABLE" ? "Đã mở lại mục kho." : action === "DISABLE" ? "Đã tạm khóa mục kho." : "Đã sửa và mã hóa lại credential." });
      closeDialog();
      await load(data.page);
      return true;
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Không thể cập nhật mục kho" });
      return false;
    } finally { setBusy(false); }
  }

  async function deleteItem(item: ProductInventoryItem) {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/products/${productId}/inventory/${item.id}`, {
        method: "DELETE", headers: csrfHeader("admin_csrf"),
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload;
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        return false;
      }
      if (!response.ok) throw new Error(payload.message ?? "Không thể xóa mục kho");
      setMessage({ tone: "success", text: "Đã xóa mục kho chưa từng sử dụng." });
      closeDialog();
      await load(data.page);
      return true;
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Không thể xóa mục kho" });
      return false;
    } finally { setBusy(false); }
  }

  async function revealItem(item: ProductInventoryItem) {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/products/${productId}/inventory/${item.id}/reveal`, {
        method: "POST", headers: csrfHeader("admin_csrf"), cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload<ProductInventoryReveal>;
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        return false;
      }
      if (!response.ok || !payload.data) throw new Error(payload.message ?? "Không thể hiện credential");
      setReveal(payload.data);
      setRevealVisible(true);
      if (revealTimer.current) clearTimeout(revealTimer.current);
      revealTimer.current = setTimeout(() => { setReveal(null); setRevealVisible(false); }, 60_000);
      return true;
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Không thể hiện credential" });
      return false;
    } finally { setBusy(false); }
  }

  async function createIssue(item: ProductInventoryItem) {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/products/${productId}/inventory/${item.id}/issue`, {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ issue_type: issueType, reason: issueReason }),
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ case_code: string }>;
      if (response.status === 403 && payload.code === "REAUTH_REQUIRED") {
        setNeedsReauth(true);
        return false;
      }
      if (!response.ok || !payload.data?.case_code) throw new Error(payload.message ?? "Không thể tạo yêu cầu xử lý");
      window.location.assign(`/admin/support/${encodeURIComponent(payload.data.case_code)}`);
      return true;
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Không thể tạo yêu cầu xử lý" });
      return false;
    } finally { setBusy(false); }
  }

  async function reauthenticateAndRetry() {
    if (!reauthPassword || !/^\d{6}$/.test(reauthToken) || !dialog) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/auth/reauth", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ password: reauthPassword, token: reauthToken }),
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload;
      if (!response.ok || !payload.ok) throw new Error(payload.message ?? "Mật khẩu hoặc mã MFA không đúng");
      setNeedsReauth(false);
      setReauthPassword("");
      setReauthToken("");
      if (dialog.kind === "EDIT") await patchItem(dialog.item, "UPDATE");
      else if (dialog.kind === "DELETE") await deleteItem(dialog.item);
      else if (dialog.kind === "ISSUE") await createIssue(dialog.item);
      else await revealItem(dialog.item);
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Không thể xác thực lại" });
    } finally { setBusy(false); }
  }

  function openDialog(next: DialogState) {
    clearSensitive();
    setDialog(next);
    if (next?.kind === "ISSUE") {
      setIssueType("CREDENTIAL_INVALID");
      setIssueReason("Tài khoản đã giao bị lỗi, cần cấp mục kho thay thế.");
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const sensitiveDialog = dialog?.kind === "EDIT" || dialog?.kind === "DELETE" || dialog?.kind === "ISSUE" || dialog?.kind === "DETAIL";

  return <div className="fixed inset-0 z-[130] grid place-items-center bg-slate-950/55 p-3 sm:p-6">
    <section aria-modal="true" className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl" role="dialog">
      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-600">Kho giao hàng</p><h3 className="mt-1 text-lg font-bold text-ink">{productName}</h3><p className="mt-1 text-xs text-slate-500">Credential được mã hóa; danh sách chỉ hiển thị định danh đã che.</p></div>
        <button aria-label="Đóng" className="grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100" onClick={onClose} type="button"><X size={18} /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Sẵn sàng", data.stats.available], ["Đang giữ", data.stats.reserved], ["Đã giao", data.stats.delivered], ["Tạm khóa", data.stats.disabled]].map(([label, value]) => <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2" key={String(label)}><span className="block text-xs text-slate-500">{label}</span><strong className="mt-0.5 block text-xl text-ink">{value}</strong></div>)}</div>
        <section className="mt-5 rounded-md border border-slate-200 p-4">
          <div className="flex items-center gap-2"><PackagePlus size={17} /><h4 className="font-bold text-ink">Nhập hàng loạt</h4></div>
          <textarea className="mt-3 min-h-28 w-full resize-y rounded-md border border-slate-300 p-3 font-mono text-sm outline-none focus:border-emerald-500" onChange={(event) => setContent(event.target.value)} placeholder={"email@gmail.com|password|2fa\nemail2@gmail.com|password2|2fa2"} spellCheck={false} value={content} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-500">Mỗi dòng là một đơn vị hàng. Mã 2FA có thể để trống.</p><Button className="h-9" disabled={busy || !content.trim()} onClick={() => void importItems()}>{busy ? <LoaderCircle className="animate-spin" size={15} /> : <PackagePlus size={15} />}Thêm vào kho</Button></div>
        </section>
        {message ? <p className={`mt-4 rounded-md px-3 py-2 text-sm font-semibold ${message.tone === "success" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{message.text}</p> : null}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <label className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} /><input className="h-10 w-full rounded-md border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-emerald-500" onChange={(event) => setQueryInput(event.target.value)} placeholder="Tìm tài khoản đã che..." value={queryInput} /></label>
          <select className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-emerald-500" onChange={(event) => setStatus(event.target.value as InventoryItemStatus | "")} value={status}><option value="">Tất cả trạng thái</option>{Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </div>
        <section className="mt-3 overflow-visible rounded-md border border-slate-200">
          <div className="hidden grid-cols-[minmax(190px,1fr)_120px_minmax(150px,190px)_125px_52px] gap-3 bg-slate-50 px-3 py-2 text-[11px] font-bold uppercase text-slate-500 md:grid"><span>Tài khoản</span><span>Trạng thái</span><span>Liên kết đơn</span><span>Ngày thêm</span><span /></div>
          {loading ? <div className="grid min-h-32 place-items-center"><LoaderCircle className="animate-spin text-slate-400" /></div> : data.items.length === 0 ? <div className="grid min-h-32 place-items-center px-4 text-center text-sm text-slate-400">Không có mục kho phù hợp.</div> : data.items.map((item) => <div className="grid gap-2 border-t border-slate-100 px-3 py-3 text-sm first:border-t-0 md:grid-cols-[minmax(190px,1fr)_120px_minmax(150px,190px)_125px_52px] md:items-center" key={item.id}>
            <div className="min-w-0"><p className="truncate font-mono text-xs font-semibold text-slate-700">{item.display_hint ?? "Tài khoản đã mã hóa"}</p>{item.is_replaced ? <p className="mt-1 text-[11px] font-bold text-amber-700">Đã giao · Đã thay</p> : null}</div>
            <span className={`w-fit rounded-full px-2 py-1 text-[11px] font-semibold ${STATUS_CLASSES[item.status]}`}>{STATUS_LABELS[item.status]}</span>
            <div>{item.linked_order_code ? <a className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-blue-700 hover:underline" href={`/admin/orders/${encodeURIComponent(item.linked_order_code)}`}>{item.linked_order_code}<ExternalLink size={12} /></a> : <span className="text-slate-400">—</span>}{item.replacement_sequence ? <p className="mt-1 text-[11px] text-slate-500">Thay thế lần {item.replacement_sequence}</p> : null}</div>
            <time className="text-xs text-slate-500">{new Date(item.created_at).toLocaleDateString("vi-VN")}</time>
            <details className="relative justify-self-end"><summary aria-label="Thao tác" className="grid h-8 w-8 cursor-pointer list-none place-items-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"><EllipsisVertical size={16} /></summary><div className="absolute right-0 top-10 z-30 w-60 rounded-md border border-slate-200 bg-white p-1.5 text-left shadow-xl">
              {item.status === "AVAILABLE" || item.status === "DISABLED" ? <>
                <MenuButton icon={<Eye size={14} />} onClick={() => openDialog({ kind: "DETAIL", item })}>Xem chi tiết</MenuButton>
                <MenuButton icon={<Pencil size={14} />} onClick={() => openDialog({ kind: "EDIT", item })}>Chỉnh sửa</MenuButton>
                <MenuButton icon={item.status === "AVAILABLE" ? <Ban size={14} /> : <RotateCcw size={14} />} onClick={() => void patchItem(item, item.status === "AVAILABLE" ? "DISABLE" : "ENABLE")}>{item.status === "AVAILABLE" ? "Tạm khóa" : "Mở lại"}</MenuButton>
                <MenuButton danger icon={<Trash2 size={14} />} onClick={() => openDialog({ kind: "DELETE", item })}>Xóa khỏi kho</MenuButton>
              </> : item.status === "RESERVED" ? <>
                <MenuButton icon={<Eye size={14} />} onClick={() => openDialog({ kind: "DETAIL", item })}>Xem thông tin an toàn</MenuButton>
                {item.linked_order_code ? <MenuButton icon={<ExternalLink size={14} />} onClick={() => window.location.assign(`/admin/orders/${encodeURIComponent(item.linked_order_code!)}`)}>Đi tới đơn đang giữ</MenuButton> : null}
              </> : <>
                {item.linked_order_code ? <MenuButton icon={<ExternalLink size={14} />} onClick={() => window.location.assign(`/admin/orders/${encodeURIComponent(item.linked_order_code!)}`)}>Xem đơn đã giao</MenuButton> : null}
                <MenuButton icon={<RotateCcw size={14} />} onClick={() => window.location.assign(item.support_case_code ? `/admin/support/${encodeURIComponent(item.support_case_code)}` : `/admin/support?q=${encodeURIComponent(item.linked_order_code ?? "")}`)}>Xem lịch sử</MenuButton>
                <MenuButton icon={<CircleAlert size={14} />} onClick={() => openDialog({ kind: "ISSUE", item })}>Báo sản phẩm lỗi / giao nhầm</MenuButton>
                <MenuButton icon={<PackagePlus size={14} />} onClick={() => item.support_case_code ? window.location.assign(`/admin/support/${encodeURIComponent(item.support_case_code)}`) : openDialog({ kind: "ISSUE", item })}>Đổi sản phẩm giao</MenuButton>
              </>}
            </div></details>
          </div>)}
        </section>
        <div className="mt-3 flex items-center justify-between text-xs text-slate-500"><span>{data.total} mục phù hợp · {data.stats.total} tổng kho</span><div className="flex items-center gap-2"><button aria-label="Trang trước" className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 disabled:opacity-40" disabled={loading || data.page <= 1} onClick={() => void load(data.page - 1)} type="button"><ChevronLeft size={15} /></button><span>{data.page}/{pages}</span><button aria-label="Trang sau" className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 disabled:opacity-40" disabled={loading || data.page >= pages} onClick={() => void load(data.page + 1)} type="button"><ChevronRight size={15} /></button></div></div>
      </div>
    </section>

    {dialog ? <div className="fixed inset-0 z-[150] grid place-items-center bg-slate-950/60 p-4"><button aria-label="Đóng" className="absolute inset-0" onClick={closeDialog} type="button" /><section className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-2xl">
      <header className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white px-5 py-4"><div><p className="text-xs font-bold uppercase tracking-wide text-emerald-600">Quản lý mục kho</p><h4 className="mt-1 text-lg font-bold text-ink">{dialog.kind === "EDIT" ? "Chỉnh sửa credential" : dialog.kind === "DELETE" ? "Xóa sản phẩm khỏi kho?" : dialog.kind === "ISSUE" ? "Xử lý sản phẩm đã giao" : "Thông tin an toàn"}</h4></div><button aria-label="Đóng" className="grid h-8 w-8 place-items-center rounded-md hover:bg-slate-100" onClick={closeDialog} type="button"><X size={17} /></button></header>
      <div className="space-y-4 p-5">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4"><p className="text-xs font-bold uppercase text-slate-400">Tài khoản</p><p className="mt-1 font-mono text-sm font-semibold text-slate-900">{dialog.item.display_hint ?? "Tài khoản đã mã hóa"}</p><div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><span className="text-slate-400">Trạng thái</span><p className="font-semibold">{STATUS_LABELS[dialog.item.status]}</p></div><div><span className="text-slate-400">Ngày nhập</span><p className="font-semibold">{dateLabel(dialog.item.created_at)}</p></div>{dialog.item.linked_order_code ? <div className="col-span-2"><span className="text-slate-400">Đơn liên quan</span><p><a className="font-mono font-semibold text-blue-700 hover:underline" href={`/admin/orders/${encodeURIComponent(dialog.item.linked_order_code)}`}>{dialog.item.linked_order_code}</a></p></div> : null}</div></div>
        {dialog.kind === "DETAIL" ? <>
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><ShieldAlert className="mr-2 inline" size={16} />Mật khẩu và 2FA được ẩn mặc định. Thao tác hiện dữ liệu sẽ được ghi audit.</div>
          {reveal ? <div className="space-y-3 rounded-md border border-slate-200 p-4"><div><p className="text-xs font-bold uppercase text-slate-400">Email / tài khoản</p><p className="mt-1 break-all font-mono text-sm">{reveal.account || "—"}</p></div><div><p className="text-xs font-bold uppercase text-slate-400">Mật khẩu</p><p className="mt-1 break-all font-mono text-sm">{revealVisible ? reveal.password || "—" : "••••••••••••"}</p></div><div><p className="text-xs font-bold uppercase text-slate-400">Mã 2FA</p><p className="mt-1 break-all font-mono text-sm">{revealVisible ? reveal.twoFactor || "Không có" : "••••••••••••"}</p></div><div className="flex gap-2"><Button className="h-9" onClick={() => setRevealVisible((value) => !value)} variant="secondary">{revealVisible ? <EyeOff size={15} /> : <Eye size={15} />}{revealVisible ? "Ẩn" : "Hiện"}</Button><Button className="h-9" onClick={() => void navigator.clipboard.writeText([reveal.account, reveal.password, reveal.twoFactor].filter(Boolean).join("|"))} variant="secondary"><Copy size={15} />Copy</Button></div></div> : <Button disabled={busy} onClick={() => void revealItem(dialog.item)}>{busy ? <LoaderCircle className="animate-spin" size={15} /> : <Eye size={15} />}Hiện thông tin đăng nhập</Button>}
        </> : null}
        {dialog.kind === "EDIT" ? <><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Credential mới<textarea className="min-h-28 rounded-md border border-slate-300 p-3 font-mono text-sm outline-none focus:border-emerald-500" onChange={(event) => setEditContent(event.target.value)} placeholder="email@gmail.com|password|2fa" spellCheck={false} value={editContent} /></label><p className="text-xs text-slate-500">Giá trị mới sẽ được kiểm tra và mã hóa AES-GCM. Không sửa được hàng đang giữ hoặc đã giao.</p><Button disabled={busy || !editContent.trim()} onClick={() => void patchItem(dialog.item, "UPDATE")}>{busy ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}Lưu credential mới</Button></> : null}
        {dialog.kind === "DELETE" ? <><div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p className="font-bold">Hành động này không thể hoàn tác.</p><p className="mt-1">Server chỉ xóa nếu mục này chưa từng được giữ, giao hoặc tham chiếu trong lịch sử.</p></div><Button disabled={busy} onClick={() => void deleteItem(dialog.item)} variant="danger">{busy ? <LoaderCircle className="animate-spin" size={15} /> : <Trash2 size={15} />}Xóa khỏi kho</Button></> : null}
        {dialog.kind === "ISSUE" ? <><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Loại vấn đề<select className="h-11 rounded-md border border-slate-300 bg-white px-3" onChange={(event) => setIssueType(event.target.value as typeof issueType)} value={issueType}><option value="CREDENTIAL_INVALID">Account lỗi / không đăng nhập được</option><option value="WRONG_DELIVERY">Giao nhầm sản phẩm</option></select></label><label className="grid gap-1.5 text-sm font-semibold text-slate-700">Lý do<textarea className="min-h-24 rounded-md border border-slate-300 p-3 text-sm" maxLength={1000} onChange={(event) => setIssueReason(event.target.value)} value={issueReason} /></label><div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Mục cũ được xem là đã lộ credential và không bao giờ quay lại trạng thái sẵn sàng. Sau khi tạo yêu cầu, admin chọn hàng thay thế trong màn hình bảo hành.</div><Button disabled={busy || issueReason.trim().length < 3} onClick={() => void createIssue(dialog.item)}>{busy ? <LoaderCircle className="animate-spin" size={15} /> : <PackagePlus size={15} />}Tạo yêu cầu và tiếp tục đổi hàng</Button></> : null}
        {needsReauth && sensitiveDialog ? <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-4"><div><p className="font-bold text-amber-950">Xác thực lại admin</p><p className="mt-1 text-sm text-amber-800">Nhập mật khẩu và mã MFA hiện tại để tiếp tục thao tác nhạy cảm.</p></div><input autoComplete="current-password" className="h-10 w-full rounded-md border border-amber-300 bg-white px-3" onChange={(event) => setReauthPassword(event.target.value)} placeholder="Mật khẩu admin" type="password" value={reauthPassword} /><input autoComplete="one-time-code" className="h-10 w-full rounded-md border border-amber-300 bg-white px-3 font-mono" inputMode="numeric" maxLength={6} onChange={(event) => setReauthToken(event.target.value.replace(/\D/g, ""))} placeholder="Mã MFA 6 số" value={reauthToken} /><Button disabled={busy || !reauthPassword || reauthToken.length !== 6} onClick={() => void reauthenticateAndRetry()}>{busy ? <LoaderCircle className="animate-spin" size={15} /> : <ShieldAlert size={15} />}Xác thực và tiếp tục</Button></div> : null}
      </div>
    </section></div> : null}
  </div>;
}
