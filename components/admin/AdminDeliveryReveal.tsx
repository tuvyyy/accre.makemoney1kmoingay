"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";

export function AdminDeliveryReveal({ orderCode, delivered }: { orderCode: string; delivered: boolean }) {
  const [delivery, setDelivery] = useState<unknown>(null);
  const [error, setError] = useState("");
  async function reveal() {
    if (delivery) { setDelivery(null); return; }
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/delivery`, { method: "POST", headers: csrfHeader("admin_csrf") });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setError(result.message ?? "Reveal failed"); return; }
    setDelivery(result.data);
  }
  if (!delivered) return <p className="text-sm text-slate-500">Chưa có dữ liệu giao hàng.</p>;
  return <div className="space-y-3">
    <Button onClick={reveal}>{delivery ? <EyeOff size={16} /> : <Eye size={16} />}{delivery ? "Ẩn dữ liệu giao hàng" : "Xem dữ liệu giao hàng"}</Button>
    {error ? <p className="text-sm text-red-600">{error}</p> : null}
    {delivery ? <pre className="max-h-80 overflow-auto whitespace-pre-wrap border border-slate-200 bg-slate-950 p-4 text-xs text-slate-100">{JSON.stringify(delivery, null, 2)}</pre> : null}
  </div>;
}
