"use client";

import { X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";
import { moneyInputHint, parseMoneyInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { AdminVoucherInput, AdminVoucherRow, VoucherDiscountType } from "@/types";

type FieldErrors = Partial<Record<keyof AdminVoucherInput, string>>;

function localDateTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const part = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T${part(date.getHours())}:${part(date.getMinutes())}:${part(date.getSeconds())}`;
}

function initialForm(voucher?: AdminVoucherRow) {
  return {
    code: voucher?.code_normalized ?? "",
    discountType: voucher?.discount_type ?? "FIXED" as VoucherDiscountType,
    discountValue: voucher ? String(voucher.discount_value) : "",
    maxDiscountAmount: voucher?.max_discount_amount == null ? "" : String(voucher.max_discount_amount),
    minOrderAmount: String(voucher?.min_order_amount ?? 0),
    startsAt: localDateTime(voucher?.starts_at),
    endsAt: localDateTime(voucher?.ends_at),
    totalUnlimited: voucher?.usage_limit_total == null,
    totalLimit: voucher?.usage_limit_total == null ? "100" : String(voucher.usage_limit_total),
    customerUnlimited: voucher?.usage_limit_per_customer == null,
    customerLimit: voucher?.usage_limit_per_customer == null ? "1" : String(voucher.usage_limit_per_customer),
    isActive: voucher?.is_active ?? true,
  };
}

export function VoucherEditorDrawer({
  mode,
  voucher,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit";
  voucher?: AdminVoucherRow;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState(() => initialForm(voucher));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const codeLocked = Boolean(voucher && voucher.redeemed_count + voucher.reserved_count > 0);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors({});
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({});
    setMessage(null);
    const payload: AdminVoucherInput = {
      code: form.code.trim().toUpperCase(),
      discount_type: form.discountType,
      discount_value: form.discountType === "FIXED"
        ? (parseMoneyInput(form.discountValue) ?? 0)
        : Number(form.discountValue),
      max_discount_amount: form.discountType === "PERCENT" && form.maxDiscountAmount.trim()
        ? parseMoneyInput(form.maxDiscountAmount)
        : null,
      min_order_amount: parseMoneyInput(form.minOrderAmount) ?? 0,
      starts_at: form.startsAt
        ? voucher?.starts_at && form.startsAt === localDateTime(voucher.starts_at)
          ? voucher.starts_at
          : new Date(form.startsAt).toISOString()
        : null,
      ends_at: form.endsAt
        ? voucher?.ends_at && form.endsAt === localDateTime(voucher.ends_at)
          ? voucher.ends_at
          : new Date(form.endsAt).toISOString()
        : null,
      usage_limit_total: form.totalUnlimited ? null : Number(form.totalLimit),
      usage_limit_per_customer: form.customerUnlimited ? null : Number(form.customerLimit),
      is_active: form.isActive,
    };

    try {
      const response = await fetch(mode === "create" ? "/api/admin/vouchers" : `/api/admin/vouchers/${voucher?.id}`, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "content-type": "application/json", ...csrfHeader("admin_csrf") },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { errors?: FieldErrors; message?: string; ok?: boolean };
      if (!response.ok) {
        setErrors(result.errors ?? {});
        throw new Error(result.message || "Không thể lưu mã giảm giá.");
      }
      onSaved(mode === "create" ? `Đã tạo mã ${payload.code}.` : `Đã cập nhật mã ${payload.code}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Không thể lưu mã giảm giá.");
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = "mt-1 h-11 w-full rounded-md border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100 disabled:text-slate-500";
  const errorClass = "mt-1 text-xs font-medium text-red-600";

  return (
    <div aria-modal="true" className="fixed inset-0 z-[150] bg-slate-950/45" role="dialog">
      <button aria-label="Đóng" className="absolute inset-0 cursor-default" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[600px] flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase text-emerald-700">{mode === "create" ? "Tạo mã giảm giá" : "Chỉnh sửa mã"}</p>
            <h2 className="mt-1 text-xl font-bold text-slate-950">{mode === "create" ? "Cấu hình mã mới" : voucher?.code}</h2>
          </div>
          <button aria-label="Đóng" className="rounded-md p-2 text-slate-500 hover:bg-slate-100" onClick={onClose}><X size={20} /></button>
        </header>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <label className="block text-sm font-semibold text-slate-800">
              Mã giảm giá
              <input className={inputClass} disabled={codeLocked} maxLength={32} onChange={(event) => set("code", event.target.value.toUpperCase())} placeholder="SALE20" value={form.code} />
              {codeLocked ? <span className="mt-1 block text-xs font-normal text-amber-700">Mã đã được sử dụng nên không thể đổi.</span> : null}
              {errors.code ? <span className={errorClass}>{errors.code}</span> : null}
            </label>

            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">Loại giảm</legend>
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-md bg-slate-100 p-1">
                {(["FIXED", "PERCENT"] as const).map((type) => (
                  <button className={cn("h-10 rounded-md text-sm font-semibold text-slate-600", form.discountType === type && "bg-white text-slate-950 shadow-sm ring-1 ring-slate-200")} key={type} onClick={() => set("discountType", type)} type="button">
                    {type === "FIXED" ? "Số tiền" : "Phần trăm"}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-800">
                {form.discountType === "FIXED" ? "Số tiền giảm" : "Phần trăm giảm"}
                <input className={inputClass} inputMode="numeric" onChange={(event) => set("discountValue", event.target.value)} placeholder={form.discountType === "FIXED" ? "20000" : "20"} value={form.discountValue} />
                {errors.discount_value ? <span className={errorClass}>{errors.discount_value}</span> : null}
              </label>
              {form.discountType === "PERCENT" ? <label className="block text-sm font-semibold text-slate-800">
                Giảm tối đa <span className="font-normal text-slate-400">(tùy chọn)</span>
                <input className={inputClass} inputMode="numeric" onChange={(event) => set("maxDiscountAmount", event.target.value)} placeholder="30000" value={form.maxDiscountAmount} />
                {errors.max_discount_amount ? <span className={errorClass}>{errors.max_discount_amount}</span> : null}
              </label> : null}
            </div>
            <p className="-mt-3 text-xs text-slate-400">{moneyInputHint()}</p>

            <label className="block text-sm font-semibold text-slate-800">
              Đơn tối thiểu
              <input className={inputClass} inputMode="numeric" onChange={(event) => set("minOrderAmount", event.target.value)} value={form.minOrderAmount} />
              {errors.min_order_amount ? <span className={errorClass}>{errors.min_order_amount}</span> : null}
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-800">
                Bắt đầu <span className="font-normal text-slate-400">(để trống: ngay)</span>
                <input className={inputClass} onChange={(event) => set("startsAt", event.target.value)} step="1" type="datetime-local" value={form.startsAt} />
                {errors.starts_at ? <span className={errorClass}>{errors.starts_at}</span> : null}
              </label>
              <label className="block text-sm font-semibold text-slate-800">
                Kết thúc <span className="font-normal text-slate-400">(để trống: không hạn)</span>
                <input className={inputClass} onChange={(event) => set("endsAt", event.target.value)} step="1" type="datetime-local" value={form.endsAt} />
                {errors.ends_at ? <span className={errorClass}>{errors.ends_at}</span> : null}
              </label>
            </div>

            <fieldset className="border-t border-slate-200 pt-4">
              <legend className="px-1 text-sm font-semibold text-slate-800">Tổng lượt sử dụng</legend>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                <label className="flex items-center gap-2"><input checked={form.totalUnlimited} name="total-limit" onChange={() => set("totalUnlimited", true)} type="radio" />Không giới hạn</label>
                <label className="flex items-center gap-2"><input checked={!form.totalUnlimited} name="total-limit" onChange={() => set("totalUnlimited", false)} type="radio" />Giới hạn</label>
                {!form.totalUnlimited ? <input className="h-10 w-28 rounded-md border border-slate-200 px-3" min="1" onChange={(event) => set("totalLimit", event.target.value)} type="number" value={form.totalLimit} /> : null}
              </div>
              {errors.usage_limit_total ? <span className={errorClass}>{errors.usage_limit_total}</span> : null}
            </fieldset>

            <fieldset className="border-t border-slate-200 pt-4">
              <legend className="px-1 text-sm font-semibold text-slate-800">Giới hạn mỗi khách</legend>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                <label className="flex items-center gap-2"><input checked={form.customerUnlimited} name="customer-limit" onChange={() => set("customerUnlimited", true)} type="radio" />Không giới hạn</label>
                <label className="flex items-center gap-2"><input checked={!form.customerUnlimited} name="customer-limit" onChange={() => set("customerUnlimited", false)} type="radio" />Giới hạn</label>
                {!form.customerUnlimited ? <input className="h-10 w-28 rounded-md border border-slate-200 px-3" min="1" onChange={(event) => set("customerLimit", event.target.value)} type="number" value={form.customerLimit} /> : null}
              </div>
              {errors.usage_limit_per_customer ? <span className={errorClass}>{errors.usage_limit_per_customer}</span> : null}
            </fieldset>

            <label className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm font-semibold text-slate-800">
              Bật mã sau khi lưu
              <input checked={form.isActive} className="h-5 w-5 accent-emerald-600" onChange={(event) => set("isActive", event.target.checked)} type="checkbox" />
            </label>
            {errors.is_active ? <p className={errorClass}>{errors.is_active}</p> : null}
            {message ? <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{message}</p> : null}
          </div>

          <footer className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
            <Button disabled={submitting} onClick={onClose} variant="secondary">Hủy</Button>
            <Button disabled={submitting} type="submit">{submitting ? "Đang lưu..." : mode === "create" ? "Tạo mã" : "Lưu thay đổi"}</Button>
          </footer>
        </form>
      </aside>
    </div>
  );
}
