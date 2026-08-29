"use client";

import { useState } from "react";
import { Copy, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";

function readableDelivery(value: unknown) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "Không có nội dung giao hàng.";
  const record = value as Record<string, unknown>;
  if (typeof record.content === "string") return record.content;
  const labels: Record<string, string> = {
    account: "Tài khoản", code: "Mã", email: "Email", link: "Liên kết",
    password: "Mật khẩu", phone: "Số điện thoại", token: "Mã xác thực",
    username: "Tên đăng nhập",
  };
  const lines = Object.entries(record).filter(([, item]) => item != null && typeof item !== "object").map(([key, item]) => `${labels[key.toLowerCase()] ?? key}: ${String(item)}`);
  return lines.length ? lines.join("\n") : JSON.stringify(value, null, 2);
}

export function AdminDeliveryReveal({ orderCode, delivered }: { orderCode: string; delivered: boolean }) {
  const [delivery, setDelivery] = useState<unknown>(null);
  const [error, setError] = useState("");
  const content = delivery ? readableDelivery(delivery) : "";
  async function reveal() {
    if (delivery) { setDelivery(null); return; }
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/delivery`, { method: "POST", headers: csrfHeader("admin_csrf") });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setError(result.message ?? "Không thể mở dữ liệu giao hàng"); return; }
    setError("");
    setDelivery(result.data);
  }
  async function copy() {
    await navigator.clipboard.writeText(content);
  }
  if (!delivered) return null;
  return <div className="space-y-3">
    <Button className="w-full" onClick={reveal} variant="secondary">{delivery ? <EyeOff size={16} /> : <Eye size={16} />}{delivery ? "Ẩn hàng đã giao" : "Xem hàng đã giao"}</Button>
    {error ? <p className="text-sm text-red-600">{error}</p> : null}
    {delivery ? <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3"><div className="mb-2 flex items-center justify-between gap-2"><strong className="text-xs uppercase tracking-wide text-emerald-800">Nội dung giao</strong><button className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700" onClick={() => void copy()} type="button"><Copy size={13} />Sao chép</button></div><pre className="max-h-72 overflow-auto whitespace-pre-wrap text-sm leading-6 text-emerald-950">{content}</pre></div> : null}
  </div>;
}
