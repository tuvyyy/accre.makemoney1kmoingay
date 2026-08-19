"use client";

import { Check, LoaderCircle, PackagePlus, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { formatCurrency } from "@/lib/utils";
import type {
  InventoryReplacementSelectionStrategy,
  LocalInventoryReplacementOptions,
  ReplacementSourceProduct,
  SupportCaseStatus,
} from "@/types";

type Command =
  | "ACCEPT"
  | "PROVIDER_CONTACTED"
  | "PROVIDER_RESPONSE"
  | "WAIT_CUSTOMER"
  | "CUSTOMER_MESSAGE"
  | "INTERNAL_NOTE"
  | "RESOLVE"
  | "REJECT";

const REPLACEMENT_REASONS = [
  "Sản phẩm ngừng hoạt động",
  "Thông tin đăng nhập không hợp lệ",
  "Giao sai sản phẩm",
  "Khách chưa nhận được hàng",
  "Khác",
] as const;

export function AdminSupportCaseActions({
  caseCode,
  status,
  originalCost,
  fulfillmentType,
  orderStatus,
}: {
  caseCode: string;
  status: SupportCaseStatus;
  originalCost: number | null;
  fulfillmentType: string;
  orderStatus: string;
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
  const [inventory, setInventory] = useState<LocalInventoryReplacementOptions | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [selectionStrategy, setSelectionStrategy] = useState<InventoryReplacementSelectionStrategy>("AUTO");
  const [inventoryItemId, setInventoryItemId] = useState("");
  const [reasonChoice, setReasonChoice] = useState<string>(REPLACEMENT_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [replacementConfirmed, setReplacementConfirmed] = useState(false);

  const terminal = ["RESOLVED", "REJECTED", "CANCELLED"].includes(status);
  const canReplace = (status === "IN_REVIEW" || status === "WAITING_PROVIDER")
    && orderStatus === "DA_GIAO_HANG";
  const isLocalInventory = fulfillmentType === "LOCAL_INVENTORY";

  useEffect(() => {
    if (!replacementOpen || isLocalInventory) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/admin/support-cases/${encodeURIComponent(caseCode)}/replacement-sources?q=${encodeURIComponent(sourceQuery)}`,
          { signal: controller.signal },
        );
        const payload = await response.json() as { data?: ReplacementSourceProduct[] };
        if (response.ok) setSources(payload.data ?? []);
      } catch {
        // A newer search replaces this request.
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [caseCode, isLocalInventory, replacementOpen, sourceQuery]);

  useEffect(() => {
    if (!replacementOpen || !isLocalInventory) return;
    const controller = new AbortController();
    void fetch(`/api/admin/support-cases/${encodeURIComponent(caseCode)}/replacement-inventory`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json() as { data?: LocalInventoryReplacementOptions; message?: string };
        if (!response.ok || !payload.data) throw new Error(payload.message ?? "Không thể tải kho thay thế.");
        setInventory(payload.data);
        setInventoryItemId(payload.data.items[0]?.id ?? "");
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setNotice({ error: true, text: error instanceof Error ? error.message : "Không thể tải kho thay thế." });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setInventoryLoading(false);
      });
    return () => controller.abort();
  }, [caseCode, isLocalInventory, replacementOpen]);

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
      setCommand(null);
      setMessage("");
      setInternalNote("");
      setReference("");
      setNotice({ error: false, text: "Đã cập nhật yêu cầu." });
      router.refresh();
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Không thể cập nhật yêu cầu." });
    } finally {
      setBusy(false);
    }
  }

  function openReplacement() {
    if (isLocalInventory) setInventoryLoading(true);
    setReplacementOpen(true);
  }

  async function createProviderReplacement() {
    if (!selected || !window.confirm(`Xác nhận mua hàng thay thế từ ${selected.provider_name}?`)) return;
    await submitReplacement({ source_type: "API_PROVIDER", provider_product_id: selected.provider_product_id });
  }

  async function createLocalReplacement() {
    const reason = reasonChoice === "Khác" ? customReason.trim() : reasonChoice;
    if (!reason || !replacementConfirmed) return;
    if (selectionStrategy === "SPECIFIC" && !inventoryItemId) return;
    await submitReplacement({
      source_type: "LOCAL_INVENTORY",
      selection_strategy: selectionStrategy,
      inventory_item_id: selectionStrategy === "SPECIFIC" ? inventoryItemId : undefined,
      reason,
    });
  }

  async function submitReplacement(body: Record<string, unknown>) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/support-cases/${encodeURIComponent(caseCode)}/replacements`, {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Không thể cấp hàng thay thế.");
      setReplacementOpen(false);
      setSelected(null);
      setNotice({ error: false, text: "Đã đổi sản phẩm giao và cập nhật thông tin nhận hàng mới." });
      router.refresh();
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Không thể cấp hàng thay thế." });
    } finally {
      setBusy(false);
    }
  }

  return <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
    <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Xử lý yêu cầu</h2>
    {notice ? <div className={`mt-3 flex gap-2 rounded-md px-3 py-2 text-sm font-semibold ${notice.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{notice.error ? <X size={16} /> : <Check size={16} />}{notice.text}</div> : null}
    {!terminal ? <div className="mt-4 grid gap-2">
      {status === "NEW" ? <Button onClick={() => setCommand("ACCEPT")}><Check size={16} />Tiếp nhận xử lý</Button> : null}
      {status !== "NEW" ? <>
        {!isLocalInventory ? <Button onClick={() => setCommand("PROVIDER_CONTACTED")} variant="secondary">Liên hệ kho</Button> : null}
        {!isLocalInventory && status === "WAITING_PROVIDER" ? <Button onClick={() => setCommand("PROVIDER_RESPONSE")} variant="secondary">Ghi nhận phản hồi kho</Button> : null}
        <Button onClick={() => setCommand("WAIT_CUSTOMER")} variant="secondary">Yêu cầu khách bổ sung</Button>
        <Button onClick={() => setCommand("CUSTOMER_MESSAGE")} variant="secondary"><Send size={15} />Gửi cập nhật cho khách</Button>
        <Button onClick={() => setCommand("INTERNAL_NOTE")} variant="ghost">Thêm ghi chú nội bộ</Button>
        {canReplace ? <Button onClick={openReplacement}><PackagePlus size={16} />{isLocalInventory ? "Đổi sản phẩm giao" : "Tạo hàng thay thế"}</Button> : null}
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

    {replacementOpen && isLocalInventory ? <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
      <div><h3 className="font-bold text-slate-900">Đổi sản phẩm giao</h3><p className="mt-1 text-xs text-slate-500">Thông tin cũ vẫn được giữ trong lịch sử. Khách chỉ nhận dữ liệu mới qua trang đơn đã bảo vệ.</p></div>
      {inventoryLoading ? <div className="flex items-center gap-2 py-4 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={16} />Đang kiểm tra kho...</div> : null}
      {inventory ? <>
        <div className="rounded-md bg-slate-50 p-3 text-sm"><p className="text-xs font-semibold uppercase text-slate-400">Đang giao</p><p className="mt-1 font-semibold text-slate-900">{inventory.current_delivery_hint || "Thông tin đã được che"}</p><p className="mt-2 text-xs text-slate-500">Kho khả dụng: <b>{inventory.available_count}</b></p></div>
        <fieldset className="space-y-2"><legend className="mb-2 text-sm font-semibold text-slate-800">Cách chọn hàng mới</legend><label className="flex gap-3 rounded-md border border-slate-200 p-3 text-sm"><input checked={selectionStrategy === "AUTO"} name="selection" onChange={() => setSelectionStrategy("AUTO")} type="radio" /><span><b>Tự động chọn an toàn</b><small className="mt-1 block text-slate-500">Lấy mục khả dụng cũ nhất và khóa chống cấp trùng.</small></span></label><label className="flex gap-3 rounded-md border border-slate-200 p-3 text-sm"><input checked={selectionStrategy === "SPECIFIC"} name="selection" onChange={() => setSelectionStrategy("SPECIFIC")} type="radio" /><span><b>Chọn mục cụ thể</b><small className="mt-1 block text-slate-500">Chỉ hiển thị nhãn đã che, không lộ tài khoản.</small></span></label></fieldset>
        {selectionStrategy === "SPECIFIC" ? <select className="h-11 w-full rounded-md border border-slate-200 px-3 text-sm" onChange={(event) => setInventoryItemId(event.target.value)} value={inventoryItemId}><option value="">Chọn mục kho</option>{inventory.items.map((item) => <option key={item.id} value={item.id}>{item.display_hint}</option>)}</select> : null}
        <div><label className="text-sm font-semibold text-slate-800" htmlFor="replacement-reason">Lý do thay thế</label><select className="mt-2 h-11 w-full rounded-md border border-slate-200 px-3 text-sm" id="replacement-reason" onChange={(event) => setReasonChoice(event.target.value)} value={reasonChoice}>{REPLACEMENT_REASONS.map((reason) => <option key={reason}>{reason}</option>)}</select>{reasonChoice === "Khác" ? <input className="mt-2 h-11 w-full rounded-md border border-slate-200 px-3 text-sm" maxLength={240} onChange={(event) => setCustomReason(event.target.value)} placeholder="Nhập lý do" value={customReason} /> : null}</div>
        <label className="flex gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><input checked={replacementConfirmed} onChange={(event) => setReplacementConfirmed(event.target.checked)} type="checkbox" /><span>Tôi xác nhận cấp một mục kho mới cho đơn này. Mục cũ không được đưa lại vào kho.</span></label>
      </> : null}
      <div className="flex gap-2"><Button disabled={busy || inventoryLoading || !inventory?.available_count || !replacementConfirmed || (selectionStrategy === "SPECIFIC" && !inventoryItemId) || (reasonChoice === "Khác" && !customReason.trim())} onClick={() => void createLocalReplacement()}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <PackagePlus size={16} />}Xác nhận đổi hàng</Button><Button onClick={() => setReplacementOpen(false)} variant="ghost">Đóng</Button></div>
    </div> : null}

    {replacementOpen && !isLocalInventory ? <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
      <div><h3 className="font-bold text-slate-900">Tạo hàng thay thế</h3><p className="mt-1 text-xs text-slate-500">Chỉ nguồn đang hoạt động. Thao tác mua hàng yêu cầu phiên admin vừa xác thực.</p></div>
      <input className="h-11 w-full rounded-md border border-slate-200 px-3 text-sm" onChange={(event) => setSourceQuery(event.target.value)} placeholder="Tên / mã sản phẩm nguồn..." value={sourceQuery} />
      <div className="max-h-64 space-y-2 overflow-y-auto">{sources.map((source) => <button className={`w-full rounded-md border p-3 text-left ${selected?.provider_product_id === source.provider_product_id ? "border-emerald-500 bg-emerald-50" : "border-slate-200 hover:bg-slate-50"}`} key={source.provider_product_id} onClick={() => setSelected(source)} type="button"><p className="font-semibold text-slate-900">{source.product_name}</p><p className="mt-1 text-xs text-slate-500">{source.provider_name} · {source.external_product_id || "Không có mã ngoài"}</p><p className="mt-1 text-sm font-bold text-emerald-700">{formatCurrency(source.cost_price)} · {source.stock_status === "OUT_OF_STOCK" ? "Hết hàng" : source.stock_quantity == null ? "Cần kiểm tra kho" : `Còn ${source.stock_quantity}`}</p></button>)}</div>
      {selected ? <div className="rounded-md bg-slate-50 p-3 text-sm"><p>Vốn đơn gốc: <b>{originalCost == null ? "—" : formatCurrency(originalCost)}</b></p><p>Vốn hàng thay thế: <b>{formatCurrency(selected.cost_price)}</b></p><p>Chênh lệch: <b>{originalCost == null ? "—" : formatCurrency(selected.cost_price - originalCost)}</b></p></div> : null}
      <div className="flex gap-2"><Button disabled={busy || !selected || selected.stock_status === "OUT_OF_STOCK"} onClick={() => void createProviderReplacement()}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <PackagePlus size={16} />}Xác nhận cấp hàng</Button><Button onClick={() => setReplacementOpen(false)} variant="ghost">Đóng</Button></div>
    </div> : null}
  </section>;
}
