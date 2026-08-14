"use client";

import { Pencil, Plus, Power, PowerOff, Search, TicketPercent } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { VoucherEditorDrawer } from "@/components/admin/vouchers/VoucherEditorDrawer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";
import type { AdminVoucherInput, AdminVoucherPage, AdminVoucherRow, AdminVoucherStatus } from "@/types";

type StatusFilter = AdminVoucherStatus | "ALL";

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: "RUNNING", label: "Đang chạy" },
  { value: "ALL", label: "Tất cả" },
  { value: "UPCOMING", label: "Sắp diễn ra" },
  { value: "EXPIRED", label: "Đã hết hạn" },
  { value: "DISABLED", label: "Đã tắt" },
  { value: "EXHAUSTED", label: "Hết lượt" },
];

const STATUS_META: Record<AdminVoucherStatus, { label: string; tone: "green" | "blue" | "amber" | "red" | "gray" }> = {
  RUNNING: { label: "Đang chạy", tone: "green" },
  UPCOMING: { label: "Sắp diễn ra", tone: "blue" },
  EXPIRED: { label: "Đã hết hạn", tone: "gray" },
  DISABLED: { label: "Đã tắt", tone: "red" },
  EXHAUSTED: { label: "Hết lượt", tone: "amber" },
};

const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });

function money(value: number) {
  return currency.format(value).replace("₫", "đ");
}

function dateLabel(value: string | null, fallback: string) {
  return value ? date.format(new Date(value)) : fallback;
}

function voucherPayload(row: AdminVoucherRow, active: boolean): AdminVoucherInput {
  return {
    code: row.code_normalized,
    discount_type: row.discount_type,
    discount_value: row.discount_value,
    max_discount_amount: row.max_discount_amount,
    min_order_amount: row.min_order_amount,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    usage_limit_total: row.usage_limit_total,
    usage_limit_per_customer: row.usage_limit_per_customer,
    is_active: active,
  };
}

function buildHref(input: { page?: number; query: string; status: StatusFilter }) {
  const params = new URLSearchParams();
  if (input.query) params.set("q", input.query);
  if (input.status !== "RUNNING") params.set("status", input.status);
  if ((input.page ?? 1) > 1) params.set("page", String(input.page));
  const queryString = params.toString();
  return `/admin/vouchers${queryString ? `?${queryString}` : ""}`;
}

export function AdminVouchersWorkspace({
  data,
  query,
  status,
}: {
  data: AdminVoucherPage;
  query: string;
  status: StatusFilter;
}) {
  const router = useRouter();
  const [drawer, setDrawer] = useState<{ mode: "create" } | { mode: "edit"; voucher: AdminVoucherRow } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    router.push(buildHref({ query: String(form.get("q") ?? "").trim(), status }));
  }

  async function toggleVoucher(voucher: AdminVoucherRow) {
    const nextActive = !voucher.is_active;
    if (!nextActive && !window.confirm(`Tắt ${voucher.code}?\nKhách sẽ không thể áp dụng mã này cho đơn mới.`)) return;
    setBusyId(voucher.id);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/vouchers/${voucher.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify(voucherPayload(voucher, nextActive)),
      });
      const result = await response.json() as { message?: string; ok?: boolean };
      if (!response.ok) throw new Error(result.message || "Không thể cập nhật mã.");
      setNotice(nextActive ? `Đã bật lại ${voucher.code}.` : `Đã tắt ${voucher.code}.`);
      router.refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Không thể cập nhật mã.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase text-emerald-700">Quản trị hệ thống</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">Mã giảm giá</h1>
          <p className="mt-1 text-sm text-slate-500">Tạo và quản lý mã giảm giá cho đơn hàng.</p>
        </div>
        <Button onClick={() => setDrawer({ mode: "create" })}><Plus size={17} />Tạo mã</Button>
      </header>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex gap-2 overflow-x-auto pb-1 xl:pb-0">
            {STATUS_OPTIONS.map((option) => (
              <Link
                className={cn(
                  "min-w-max rounded-md px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100",
                  status === option.value && "bg-slate-900 text-white hover:bg-slate-800",
                )}
                href={buildHref({ query, status: option.value })}
                key={option.value}
              >
                {option.label}
              </Link>
            ))}
          </div>
          <form className="relative w-full xl:max-w-sm" onSubmit={submitSearch}>
            <Search className="pointer-events-none absolute left-3 top-3 text-slate-400" size={17} />
            <input
              className="h-11 w-full rounded-md border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              defaultValue={query}
              maxLength={64}
              name="q"
              placeholder="Tìm mã giảm giá..."
            />
          </form>
        </div>

        {notice ? <div aria-live="polite" className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-700">{notice}</div> : null}

        {data.items.length === 0 ? (
          <div className="flex min-h-72 flex-col items-center justify-center px-6 py-12 text-center">
            <TicketPercent className="text-slate-300" size={38} />
            <h2 className="mt-4 text-base font-bold text-slate-900">Chưa có mã giảm giá phù hợp</h2>
            <p className="mt-1 text-sm text-slate-500">Tạo mã đầu tiên hoặc thay đổi bộ lọc hiện tại.</p>
            <Button className="mt-5" onClick={() => setDrawer({ mode: "create" })}><Plus size={17} />Tạo mã</Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[1050px] w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Mã</th><th className="px-4 py-3">Ưu đãi</th>
                  <th className="px-4 py-3">Điều kiện</th><th className="px-4 py-3">Lượt dùng</th>
                  <th className="px-4 py-3">Thời gian</th><th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((voucher) => {
                  const statusMeta = STATUS_META[voucher.status];
                  const used = voucher.redeemed_count + voucher.reserved_count;
                  return (
                    <tr className="hover:bg-slate-50/70" key={voucher.id}>
                      <td className="px-4 py-3 font-mono font-bold text-slate-950">{voucher.code}</td>
                      <td className="px-4 py-3">
                        <strong className="text-slate-900">-{voucher.discount_type === "FIXED" ? money(voucher.discount_value) : `${voucher.discount_value}%`}</strong>
                        {voucher.discount_type === "PERCENT" && voucher.max_discount_amount ? <span className="mt-0.5 block text-xs text-slate-500">Tối đa {money(voucher.max_discount_amount)}</span> : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {voucher.min_order_amount > 0 ? `Đơn từ ${money(voucher.min_order_amount)}` : "Không yêu cầu tối thiểu"}
                        <span className="mt-0.5 block text-xs text-slate-500">{voucher.usage_limit_per_customer ? `${voucher.usage_limit_per_customer} lần / khách` : "Không giới hạn / khách"}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <strong>{voucher.redeemed_count} / {voucher.usage_limit_total ?? "Không giới hạn"}</strong>
                        <span className="mt-0.5 block text-xs text-slate-500">{voucher.reserved_count} đang giữ · {used} đang sử dụng</span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {dateLabel(voucher.starts_at, "Hiệu lực ngay")}
                        <span className="block text-xs text-slate-500">→ {dateLabel(voucher.ends_at, "Không hết hạn")}</span>
                      </td>
                      <td className="px-4 py-3"><Badge tone={statusMeta.tone}>{statusMeta.label}</Badge></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <Button className="h-9 px-3" onClick={() => setDrawer({ mode: "edit", voucher })} variant="secondary"><Pencil size={15} />Chỉnh sửa</Button>
                          <Button className="h-9 px-3" disabled={busyId === voucher.id} onClick={() => void toggleVoucher(voucher)} variant={voucher.is_active ? "ghost" : "secondary"}>
                            {voucher.is_active ? <PowerOff size={15} /> : <Power size={15} />}{voucher.is_active ? "Tắt" : "Bật lại"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <footer className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
          <span>Hiển thị {data.items.length} / {data.total}</span>
          <div className="flex gap-2">
            <Link aria-disabled={data.page <= 1} className={cn("rounded-md border border-slate-200 px-3 py-2 font-semibold text-slate-700", data.page <= 1 && "pointer-events-none opacity-40")} href={buildHref({ page: data.page - 1, query, status })}>Trước</Link>
            <span className="px-2 py-2">{data.page} / {data.totalPages}</span>
            <Link aria-disabled={data.page >= data.totalPages} className={cn("rounded-md border border-slate-200 px-3 py-2 font-semibold text-slate-700", data.page >= data.totalPages && "pointer-events-none opacity-40")} href={buildHref({ page: data.page + 1, query, status })}>Sau</Link>
          </div>
        </footer>
      </section>

      {drawer ? <VoucherEditorDrawer
        mode={drawer.mode}
        onClose={() => setDrawer(null)}
        onSaved={(message) => { setDrawer(null); setNotice(message); router.refresh(); }}
        voucher={drawer.mode === "edit" ? drawer.voucher : undefined}
      /> : null}
    </div>
  );
}
