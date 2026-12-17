"use client";

import { useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { AlertTriangle, Check, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  coverageMinutes, displayWarrantyPolicy, isWarrantyPolicy, policyLabel, remedies,
  shortTerm, termMinutes, units, validTerms, WARRANTY_OPTIONS, type WarrantyTerms,
} from "@/lib/warranty";
import type { Product } from "@/types/products";
import type { ProductDraft } from "./ShopProductPanel";
import { readProductRawValue } from "./product-helpers";

const panel = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
const field = "h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15";
const standard = ["12h", "24h", "3 ngày", "7 ngày", "15 ngày", "1 tháng", "3 tháng", "6 tháng", "10 tháng", "1 năm"];
const durationOf = (policy: string) => policy.replace(/^Bảo hành /, "");

function TermInput({ value, label, change }: { value: string; label: string; change: (value: string) => void }) {
  const amount = value.match(/^\d+/)?.[0] ?? "";
  const unit = value.endsWith("h") ? "giờ" : value.slice(amount.length).trim();
  function set(n: string, u: string) { change(n + (u === "giờ" ? "h" : " " + u)); }
  return <div>
    <div className="flex gap-2">
      <input className={cn(field, "w-24 flex-1")} aria-label={label} inputMode="numeric" placeholder="Số lượng" value={amount}
        onChange={e => set(e.target.value.replace(/\D/g, "").slice(0, 5), unit)} />
      <select className={cn(field, "w-28")} aria-label={"Đơn vị " + label} value={unit} onChange={e => set(amount, e.target.value)}>
        {units.map(u => <option key={u}>{u}</option>)}
      </select>
    </div>
    {!termMinutes(value) && <p role="alert" className="mt-1 text-xs text-red-700">Nhập số nguyên dương, tối đa 10 năm.</p>}
  </div>;
}

function chip(active: boolean) {
  return cn("min-h-9 rounded-lg border px-2 py-1.5 text-xs font-semibold transition focus-visible:outline-emerald-600",
    active ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-500");
}

type Template = { name: string; warranty_policy: string; warranty_terms: WarrantyTerms };

export function WarrantyEditor({ draft, onChange, product, children }: {
  draft: ProductDraft; onChange: Dispatch<SetStateAction<ProductDraft>>; product: Product | null; children: ReactNode;
}) {
  const { terms, warrantyPolicy: policy } = draft;
  const [custom, setCustom] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [message, setMessage] = useState("");
  function change(patch: Partial<ProductDraft>) { onChange(old => ({ ...old, ...patch })); }
  function update(patch: Partial<WarrantyTerms>) { change({ terms: { ...terms, ...patch } }); }
  const duration = durationOf(policy);
  const fixed = /^Bảo hành \d*(h| ngày| tháng| năm)$/.test(policy);
  const full = policy === "Bảo hành full";
  const covered = fixed || full || policy === "Bảo hành login";
  const raw = readProductRawValue(product?.provider_product?.raw_data ?? {}, [["warranty"], ["warranty_policy"], ["warranty_text"]]);
  const source = draft.sourcePolicy || displayWarrantyPolicy(raw) || "";
  const ours = coverageMinutes(policy, terms.usage);
  const theirs = coverageMinutes(source);
  const usageMinutes = termMinutes(terms.usage);
  const risk = product && draft.fulfillmentMode === "API" && ours != null && theirs != null && ours > theirs;
  async function loadTemplates() {
    setMessage("Đang tải…");
    try {
      const response = await fetch("/api/admin/products?warranty_templates=1", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const { data } = await response.json() as { data: Template[] };
      const rows = data.filter(row => isWarrantyPolicy(row.warranty_policy) && validTerms(row.warranty_terms));
      setTemplates(rows);
      setMessage(rows.length ? "" : "Chưa có mẫu. Lưu một chính sách để dùng lại.");
    } catch { setMessage("Không tải được mẫu. Bạn có thể thử lại."); }
  }

  return <>
    <div className="min-w-0 space-y-4">
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-sm font-bold text-ink"><ShieldCheck className="text-emerald-700" size={18} />Gói bán & bảo hành</h4>
          <button className="text-xs font-semibold text-emerald-700 hover:underline" type="button" onClick={loadTemplates}>Dùng lại chính sách</button>
        </div>
        {message && <p role="status" className="mt-2 text-xs text-slate-500">{message}</p>}
        {templates.length > 0 && <select className={cn(field, "mt-3 w-full")} aria-label="Mẫu chính sách" value="" onChange={e => {
          const row = templates[Number(e.target.value)];
          if (row && e.target.value) { change({ warrantyPolicy: row.warranty_policy, terms: row.warranty_terms }); setCustom(false); }
        }}><option value="">Chọn sản phẩm để sao chép gói và bảo hành</option>
          {templates.map((row, i) => <option value={i} key={i}>{row.name} · {policyLabel(row.warranty_policy, row.warranty_terms.usage)}</option>)}
        </select>}
        <div className="mt-5 flex items-center justify-between gap-3">
          <strong className="text-sm text-ink">Thời hạn sử dụng</strong>
          <label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={terms.usage !== null} onChange={e => update({ usage: e.target.checked ? "1 tháng" : null })} />Có thời hạn</label>
        </div>
        {terms.usage !== null && <div className="mt-2"><TermInput label="Thời hạn sử dụng" value={terms.usage} change={usage => update({ usage })} /></div>}
        <fieldset className="mt-5 border-t border-slate-100 pt-3">
          <legend className="pr-3 text-sm font-semibold text-ink">Bảo hành cho khách</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([["Không", "Không bảo hành"], ["Đăng nhập", "Bảo hành login"], ["Theo hạn", "Bảo hành 7 ngày"], ["Trọn gói", "Bảo hành full"]] as const).map(([label, key]) => {
              const active = key === "Bảo hành 7 ngày" ? fixed : policy === key;
              return <button key={key} className={chip(active)} type="button" aria-pressed={active} onClick={() => {
                if (!active) { change({ warrantyPolicy: key }); setCustom(false); }
              }}>{label}</button>;
            })}
          </div>
          {!covered && policy !== "Không bảo hành" && <p className="mt-3 text-xs text-slate-500">{policy || "Chưa chọn chính sách"} · Giữ nguyên nếu bạn chưa chọn lại.</p>}
          {fixed && <div className="mt-4 space-y-2">
            {[[0, 2], [2, 5], [5, 10]].map(([from, to], i) => <div className="flex items-start gap-1.5" key={from}>
              <span className="mt-2.5 w-12 shrink-0 text-xs font-medium text-slate-500">{["Giờ", "Ngày", "Dài hạn"][i]}</span>
              <div className="flex flex-wrap gap-1.5">{standard.slice(from, to).map(term => <button type="button" key={term} className={chip(duration === term)} aria-pressed={duration === term} onClick={() => {
                setCustom(false); change({ warrantyPolicy: "Bảo hành " + term });
              }}>{shortTerm(term)}</button>)}</div>
            </div>)}
            <button type="button" className="py-1 text-xs font-semibold text-emerald-700" onClick={() => setCustom(true)}>+ Tùy chỉnh thời hạn</button>
            {(custom || !standard.includes(duration)) && <TermInput value={duration} label="Thời hạn bảo hành" change={term => change({ warrantyPolicy: "Bảo hành " + term })} />}
          </div>}
        </fieldset>
        {full && !terms.usage && <p className="mt-3 text-xs leading-5 text-amber-800">Bật “Có thời hạn” để tính ngày hết bảo hành theo gói. Đơn cũ giữ chính sách ban đầu.</p>}
        {ours != null && usageMinutes != null && ours > usageMinutes && <p role="alert" className="mt-3 text-xs font-semibold text-amber-800">Thời hạn bảo hành dài hơn thời hạn sử dụng. Kiểm tra lại trước khi lưu.</p>}
        <p className="mt-4 text-xs leading-5 text-slate-500">Tính từ khi giao hàng thành công. 1 tháng = 30 ngày, 1 năm = 365 ngày.</p>
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-3 text-xs font-semibold text-emerald-800" aria-live="polite">
          <Check size={15} />{terms.usage && termMinutes(terms.usage) ? "Dùng " + shortTerm(terms.usage) + " · " : ""}{isWarrantyPolicy(policy) ? policyLabel(policy, terms.usage) : "Giữ chính sách hiện tại"}
        </div>
      </section>
      {product && draft.fulfillmentMode === "API" && <section className={panel}>
        <label className="block text-sm font-semibold text-ink">Bảo hành của nhà cung cấp
          <select className={cn(field, "mt-2 w-full font-normal")} value={draft.sourcePolicy} onChange={e => change({ sourcePolicy: e.target.value })}>
            <option value="">Theo API · {raw || "Chưa có thông tin"}</option>
            {WARRANTY_OPTIONS.map(option => <option key={option}>{option}</option>)}
          </select>
        </label>
        {risk ? <p role="alert" className="mt-3 flex gap-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900"><AlertTriangle size={16} className="shrink-0" />Shop cam kết lâu hơn nguồn. Shop tự chịu phần bảo hành vượt hạn của nhà cung cấp.</p>
          : <p className="mt-2 text-xs text-slate-500">Chỉ quản trị viên thấy thông tin này.{covered && theirs == null ? " Chưa đủ dữ liệu để so sánh thời hạn." : ""}</p>}
      </section>}
    </div>
    <div className="min-w-0 space-y-4">
      {children}
      {covered && <section className={panel}>
        <h4 className="text-sm font-bold text-ink">Phương án xử lý khi có lỗi</h4>
        <p className="mt-1 text-xs text-slate-500">Có thể chọn nhiều phương án. Shop duyệt từng yêu cầu.</p>
        <div className="my-4 grid gap-3">
          {remedies.map(item => <label className="flex items-center gap-2.5 text-sm text-slate-700" key={item}>
            <input className="size-4 accent-emerald-700" type="checkbox" checked={terms.remedies.includes(item)} onChange={e => update({ remedies: e.target.checked ? [...terms.remedies, item] : terms.remedies.filter(v => v !== item) })} />{item}
          </label>)}
        </div>
        <label className="block text-sm font-semibold text-ink">Điều kiện bảo hành
          <textarea className={cn(field, "mt-2 h-24 w-full resize-y py-2 font-normal")} maxLength={1200} value={terms.conditions} onChange={e => update({ conditions: e.target.value })} placeholder="Ví dụ, giữ nguyên thông tin tài khoản và gửi ảnh lỗi để shop kiểm tra." />
        </label>
      </section>}
    </div>
  </>;
}
