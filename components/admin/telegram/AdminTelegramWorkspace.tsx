"use client";

import { Bell, Bot, CircleOff, Clock3, Radio, Send, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import type { TelegramAdminStats } from "@/lib/db/telegram-notifications";

export function AdminTelegramWorkspace({
  stats,
  products,
  channelConfigured,
  botConfigured,
}: {
  stats: TelegramAdminStats;
  products: Array<{ id: string; name: string }>;
  channelConfigured: boolean;
  botConfigured: boolean;
}) {
  const [audience, setAudience] = useState<"ALL" | "ENABLED" | "PRODUCT">("ENABLED");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const message = String(form.get("message") ?? "").trim();
    const shopProductId = String(form.get("shopProductId") ?? "") || null;
    if (!message) return setNotice("Vui lòng nhập nội dung thông báo.");
    if (audience === "PRODUCT" && !shopProductId) return setNotice("Vui lòng chọn sản phẩm.");
    if (!window.confirm("Đưa thông báo này vào hàng đợi Telegram?")) return;

    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/telegram/broadcast", {
        method: "POST",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify({
          audience,
          message,
          shopProductId,
          includeChannel: form.get("includeChannel") === "on",
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "Không thể tạo thông báo.");
      setNotice(result.message ?? "Đã đưa thông báo vào hàng đợi.");
      event.currentTarget.reset();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Không thể tạo thông báo.");
    } finally {
      setBusy(false);
    }
  }

  const cards = [
    { label: "Người dùng", value: stats.registered, icon: Users, tone: "text-blue-700 bg-blue-50" },
    { label: "Đang bật thông báo", value: stats.enabled, icon: Bell, tone: "text-emerald-700 bg-emerald-50" },
    { label: "Đã chặn bot", value: stats.blocked, icon: CircleOff, tone: "text-red-700 bg-red-50" },
    { label: "Đang chờ gửi", value: stats.pending, icon: Clock3, tone: "text-amber-700 bg-amber-50" },
  ];

  return (
    <div className="space-y-5">
      <header className="border-b border-slate-200 pb-4">
        <p className="text-xs font-bold uppercase text-emerald-700">Kênh thông báo</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-950">Telegram</h1>
          <Badge tone={botConfigured ? "green" : "red"}><Bot size={13} /> {botConfigured ? "Bot đã cấu hình" : "Thiếu bot token"}</Badge>
        </div>
        <p className="mt-1 text-sm text-slate-500">Theo dõi hàng đợi và gửi thông báo đến người dùng bot.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ icon: Icon, label, tone, value }) => (
          <article className="rounded-lg border border-slate-200 bg-white p-4" key={label}>
            <div className={`inline-flex h-9 w-9 items-center justify-center rounded-md ${tone}`}><Icon size={18} /></div>
            <p className="mt-3 text-sm font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-950">{value.toLocaleString("vi-VN")}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <form className="rounded-lg border border-slate-200 bg-white p-5" onSubmit={submit}>
          <div className="flex items-center gap-2">
            <Send className="text-emerald-700" size={19} />
            <h2 className="text-lg font-bold text-slate-950">Tạo thông báo</h2>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">
              Nhóm người nhận
              <select
                className="mt-2 h-11 w-full rounded-md border border-slate-200 bg-white px-3 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                onChange={(event) => setAudience(event.target.value as typeof audience)}
                value={audience}
              >
                <option value="ENABLED">Người đang bật thông báo</option>
                <option value="ALL">Tất cả người dùng Telegram</option>
                <option value="PRODUCT">Người theo dõi sản phẩm</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Sản phẩm
              <select
                className="mt-2 h-11 w-full rounded-md border border-slate-200 bg-white px-3 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                disabled={audience !== "PRODUCT"}
                name="shopProductId"
              >
                <option value="">Chọn sản phẩm</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
            </label>
          </div>
          <label className="mt-4 block text-sm font-semibold text-slate-700">
            Nội dung
            <textarea
              className="mt-2 min-h-40 w-full resize-y rounded-md border border-slate-200 p-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              maxLength={3500}
              name="message"
              placeholder="Nhập thông báo dạng văn bản thuần..."
              required
            />
          </label>
          {channelConfigured ? (
            <label className="mt-4 flex items-center gap-2 text-sm font-medium text-slate-700">
              <input className="h-4 w-4 accent-emerald-600" name="includeChannel" type="checkbox" />
              Gửi thêm vào Telegram channel đã cấu hình
            </label>
          ) : null}
          {notice ? <p className="mt-4 rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">{notice}</p> : null}
          <div className="mt-5 flex justify-end"><Button disabled={busy} type="submit"><Send size={16} />{busy ? "Đang tạo..." : "Đưa vào hàng đợi"}</Button></div>
        </form>

        <aside className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2"><Radio className="text-blue-700" size={19} /><h2 className="font-bold text-slate-950">Vận hành</h2></div>
          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            <div className="flex justify-between py-3"><dt className="text-slate-500">Đã gửi</dt><dd className="font-bold text-slate-900">{stats.sent.toLocaleString("vi-VN")}</dd></div>
            <div className="flex justify-between py-3"><dt className="text-slate-500">Gửi thất bại</dt><dd className="font-bold text-red-700">{stats.failed.toLocaleString("vi-VN")}</dd></div>
            <div className="flex justify-between py-3"><dt className="text-slate-500">Channel</dt><dd className="font-semibold text-slate-900">{channelConfigured ? "Đã cấu hình" : "Chưa cấu hình"}</dd></div>
          </dl>
          <p className="mt-4 text-xs leading-5 text-slate-500">Trang này chỉ tạo hàng đợi. Cron worker gửi theo batch, có retry giới hạn và không làm chậm request admin.</p>
        </aside>
      </section>
    </div>
  );
}
