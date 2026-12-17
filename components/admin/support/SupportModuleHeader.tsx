import { BarChart3, LifeBuoy, ShieldCheck } from "lucide-react";
import Link from "next/link";

export function SupportModuleHeader({ active }: { active: "cases" | "analytics" | "warranty" }) {
  return <header className="border-b border-slate-200 pb-4">
    <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-700"><LifeBuoy size={15} /> Vận hành sau bán</p>
    <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-bold text-slate-950">Hỗ trợ & Bảo hành</h1><p className="mt-1 text-sm text-slate-500">Xử lý yêu cầu và đánh giá chất lượng thực tế của từng nguồn hàng.</p></div>
      <nav className="flex flex-wrap rounded-md border border-slate-200 bg-white p-1" aria-label="Hỗ trợ và bảo hành">
        <Link className={`inline-flex items-center gap-2 rounded px-3 py-2 text-sm font-semibold ${active === "cases" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"}`} href="/admin/support"><LifeBuoy size={15} />Yêu cầu</Link>
        <Link className={`inline-flex items-center gap-2 rounded px-3 py-2 text-sm font-semibold ${active === "warranty" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"}`} href="/admin/support?request_kind=WARRANTY"><ShieldCheck size={15} />Bảo hành</Link>
        <Link className={`inline-flex items-center gap-2 rounded px-3 py-2 text-sm font-semibold ${active === "analytics" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"}`} href="/admin/support/analytics"><BarChart3 size={15} />Phân tích</Link>
      </nav>
    </div>
  </header>;
}
