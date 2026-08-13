"use client";

import { Check, LoaderCircle, PackagePlus, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { formatCurrency } from "@/lib/utils";
import type { ReplacementSourceProduct, SupportCaseStatus } from "@/types";

type Command = "ACCEPT" | "PROVIDER_CONTACTED" | "PROVIDER_RESPONSE" | "WAIT_CUSTOMER" | "CUSTOMER_MESSAGE" | "INTERNAL_NOTE" | "RESOLVE" | "REJECT";

export function AdminSupportCaseActions({
  caseCode,
  status,
  originalCost,
}: {
  caseCode: string;
  status: SupportCaseStatus;
  originalCost: number | null;
}) {
  const router = useRouter();
  const [command, setCommand] = useState<Command | null>(null);
  const [message, setMessage] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [reference, setReference] = useState("");
  const [resolution, setResolution] = useState("GUIDANCE");
  const [providerResult, setProviderResult] = useState("FIXED");
  const [keepWaiting, setKeepWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [replacementOpen, setReplacementOpen] = useState(false);
  const [sourceQuery, setSourceQuery] = useState("");
  const [sources, setSources] = useState<ReplacementSourceProduct[]>([]);
  const [selected, setSelected] = useState<ReplacementSourceProduct | null>(null);
  const terminal = ["RESOLVED", "REJECTED", "CANCELLED"].includes(status);
  const canReplace = status === "IN_REVIEW" || status === "WAITING_PROVIDER";

  useEffect(() => {
    if (!replacementOpen) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/support-cases/${encodeURIComponent(caseCode)}/replacement-sources?q=${encodeURIComponent(sourceQuery)}`, { signal: controller.signal });
        const payload = await response.json() as { data?: ReplacementSourceProduct[] };
        if (response.ok) setSources(payload.data ?? []);
      } catch {
        // A newer search replaces this request.
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [caseCode, replacementOpen, sourceQuery]);

  async function sendCommand(event: FormEvent) {
    event.preventDefault();
    if (!command) return;
    setBusy(true);
    setNotice(null);
    const body: Record<string, unknown> = { action: command };
    if (["WAIT_CUSTOMER", "CUSTOMER_MESSAGE", "INTERNAL_NOTE", "PROVIDER_RESPONSE"].includes(command)) body.message = message;
    if (command === "PROVIDER_CONTACTED") {
      body.message = message;
      body.provider_reference = reference;
    }
    if (command === "PROVIDER_RESPONSE") {
      body.provider_reference = reference;
      body.result = providerResult;
      body.keep_waiting = keepWaiting;
    }
    if (command === "RESOLVE") {
      body.resolution_type = resolution;
      body.resolution_note = message;
      body.internal_note = internalNote;
    }
    if (command === "REJECT") {
      body.reason = message;
      body.internal_note = internalNote;
    }
    try {
      const response = await fetch(`/api/admin/support-cases/${encodeURIComponent(caseCode)}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Không thể cập nhật yêu cầu.");
      setCommand(null); setMessage(""); setInternalNote(""); setReference("");
      setNotice({ error: false, text: "Đã cập nhật yêu cầu." });
      router.refresh();
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Không thể cập nhật yêu cầu." });
    } finally { setBusy(false); }
  }

  async function createReplacement() {
    if (!selected || !window.confirm(`Xác nhận mua hàng thay thế từ ${selected.provider_name}?`)) return;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(`/api/admin/support-cases/${encodeURIComponent(caseCode)}/replacements`, {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({ provider_product_id: selected.provider_product_id }),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Không thể cấp hàng thay thế.");
      setReplacementOpen(false); setSelected(null);
      setNotice({ error: false, text: "Đã xử lý yêu cầu cấp hàng thay thế." });
      router.refresh();
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Không thể cấp hàng thay thế." });
    } finally { setBusy(false); }
  }

  return <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
    <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Xử lý yêu cầu</h2>
    {notice ? <div className={`mt-3 flex gap-2 rounded-md px-3 py-2 text-sm font-semibold ${notice.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{notice.error ? <X size={16} /> : <Check size={16} />}{notice.text}</div> : null}
    {!terminal ? <div className="mt-4 grid gap-2">
      {status === "NEW" ? <Button onClick={() => setCommand("ACCEPT")}><Check size={16} />Tiếp nhận xử lý</Button> : null}
      {status !== "NEW" ? <>
        <Button onClick={() => setCommand("PROVIDER_CONTACTED")} variant="secondary">Liên hệ kho</Button>
        {status === "WAITING_PROVIDER" ? <Button onClick={() => setCommand("PROVIDER_RESPONSE")} variant="secondary">Ghi nhận phản hồi kho</Button> : null}
        <Button onClick={() => setCommand("WAIT_CUSTOMER")} variant="secondary">Yêu cầu khách bổ sung</Button>
        <Button onClick={() => setCommand("CUSTOMER_MESSAGE")} variant="secondary"><Send size={15} />Gửi cập nhật cho khách</Button>
        <Button onClick={() => setCommand("INTERNAL_NOTE")} variant="ghost">Thêm ghi chú nội bộ</Button>
        {canReplace ? <Button onClick={() => setReplacementOpen(true)}><PackagePlus size={16} />Tạo hàng thay thế</Button> : null}
        <div className="grid grid-cols-2 gap-2"><Button onClick={() => setCommand("RESOLVE")} variant="secondary">Giải quyết</Button><Button onClick={() => setCommand("REJECT")} variant="danger">Từ chối</Button></div>
      </> : null}
    </div> : <p className="mt-3 text-sm text-slate-500">Yêu cầu đã kết thúc và chỉ còn chế độ xem lịch sử.</p>}

    {command === "ACCEPT" ? <form className="mt-4 border-t border-slate-200 pt-4" onSubmit={sendCommand}><p className="text-sm text-slate-600">Xác nhận tiếp nhận và chuyển yêu cầu sang trạng thái đang kiểm tra.</p><div className="mt-3 flex gap-2"><Button disabled={busy} type="submit">{busy ? <LoaderCircle className="animate-spin" size={16} /> : null}Xác nhận</Button><Button onClick={() => setCommand(null)} variant="ghost">Hủy</Button></div></form> : null}
    {command && command !== "ACCEPT" ? <form className="mt-4 space-y-3 border-t border-slate-200 pt-4" onSubmit={sendCommand}>
      <h3 className="font-bold text-slate-900">{command === "RESOLVE" ? "Giải quyết yêu cầu" : command === "REJECT" ? "Từ chối yêu cầu" : command === "INTERNAL_NOTE" ? "Ghi chú nội bộ" : "Nội dung xử lý"}</h3>
      {command === "RESOLVE" ? <select className="h-11 w-full rounded-md border border-slate-200 px-3 text-sm" onChange={(event) => setResolution(event.target.value)} value={resolution}><option value="GUIDANCE">Hướng dẫn thành công</option><option value="PROVIDER_FIXED">Kho đã sửa</option><option value="NO_FAULT_FOUND">Không tìm thấy lỗi</option><option value="OUT_OF_WARRANTY">Hết bảo hành</option><option value="OTHER">Khác</option></select> : null}
      {command === "PROVIDER_RESPONSE" ? <><select className="h-11 w-full rounded-md border border-slate-200 px-3 text-sm" onChange={(event) => setProviderResult(event.target.value)} value={providerResult}><option value="FIXED">Kho đã sửa</option><option value="REPLACED">Kho cấp hàng thay thế</option><option value="WAIT">Kho yêu cầu chờ thêm</option><option value="REJECTED">Kho từ chối</option><option value="OTHER">Khác</option></select><label className="flex items-center gap-2 text-sm text-slate-600"><input checked={keepWaiting} onChange={(event) => setKeepWaiting(event.target.checked)} type="checkbox" />Tiếp tục giữ trạng thái chờ kho</label></> : null}
      <textarea className="min-h-28 w-full rounded-md border border-slate-200 px-3 py-2 text-sm" maxLength={3000} onChange={(event) => setMessage(event.target.value)} placeholder={command === "INTERNAL_NOTE" ? "Chỉ admin nhìn thấy..." : "Nội dung..."} required={command !== "PROVIDER_CONTACTED"} value={message} />
      {["PROVIDER_CONTACTED", "PROVIDER_RESPONSE"].includes(command) ? <input className="h-11 w-full rounded-md border border-slate-200 px-3 text-sm" maxLength={160} onChange={(event) => setReference(event.target.value)} placeholder="Mã ticket/reference bên kho" value={reference} /> : null}
      {["RESOLVE", "REJECT"].includes(command) ? <textarea className="min-h-20 w-full rounded-md border border-slate-200 px-3 py-2 text-sm" maxLength={3000} onChange={(event) => setInternalNote(event.target.value)} placeholder="Ghi chú nội bộ (khách không nhìn thấy)" value={internalNote} /> : null}
      <div className="flex gap-2"><Button disabled={busy} type="submit">{busy ? <LoaderCircle className="animate-spin" size={16} /> : null}Lưu</Button><Button onClick={() => setCommand(null)} variant="ghost">Hủy</Button></div>
    </form> : null}

    {replacementOpen ? <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
      <div><h3 className="font-bold text-slate-900">Tạo hàng thay thế</h3><p className="mt-1 text-xs text-slate-500">Chỉ nguồn đang hoạt động. Thao tác mua hàng yêu cầu phiên admin vừa xác thực.</p></div>
      <input className="h-11 w-full rounded-md border border-slate-200 px-3 text-sm" onChange={(event) => setSourceQuery(event.target.value)} placeholder="Tên / mã sản phẩm nguồn..." value={sourceQuery} />
      <div className="max-h-64 space-y-2 overflow-y-auto">{sources.map((source) => <button className={`w-full rounded-md border p-3 text-left ${selected?.provider_product_id === source.provider_product_id ? "border-emerald-500 bg-emerald-50" : "border-slate-200 hover:bg-slate-50"}`} key={source.provider_product_id} onClick={() => setSelected(source)} type="button"><p className="font-semibold text-slate-900">{source.product_name}</p><p className="mt-1 text-xs text-slate-500">{source.provider_name} · {source.external_product_id || "Không có mã ngoài"}</p><p className="mt-1 text-sm font-bold text-emerald-700">{formatCurrency(source.cost_price)} · {source.stock_status === "OUT_OF_STOCK" ? "Hết hàng" : source.stock_quantity == null ? "Cần kiểm tra kho" : `Còn ${source.stock_quantity}`}</p></button>)}</div>
      {selected ? <div className="rounded-md bg-slate-50 p-3 text-sm"><p>Vốn đơn gốc: <b>{originalCost == null ? "—" : formatCurrency(originalCost)}</b></p><p>Vốn hàng thay thế: <b>{formatCurrency(selected.cost_price)}</b></p><p>Chênh lệch: <b>{originalCost == null ? "—" : formatCurrency(selected.cost_price - originalCost)}</b></p></div> : null}
      <div className="flex gap-2"><Button disabled={busy || !selected || selected.stock_status === "OUT_OF_STOCK"} onClick={() => void createReplacement()}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <PackagePlus size={16} />}Xác nhận cấp hàng</Button><Button onClick={() => setReplacementOpen(false)} variant="ghost">Đóng</Button></div>
    </div> : null}
  </section>;
}
