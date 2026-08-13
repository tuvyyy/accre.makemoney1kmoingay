import type { WarrantyTrendPoint } from "@/types";

export function WarrantyTrendChart({ rows }: { rows: WarrantyTrendPoint[] }) {
  const max = Math.max(1, ...rows.flatMap((row) => [row.deliveredOriginals, row.warrantyCases]));
  return <div className="px-5 py-5">
    <div className="mb-4 flex gap-5 text-xs font-semibold text-slate-500"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Đơn giao</span><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-amber-500" />Case bảo hành</span></div>
    {rows.length ? <div className="flex h-52 items-end gap-2 border-b border-l border-slate-200 px-3 pt-4">
      {rows.map((row) => <div className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1" key={row.periodStart} title={`${new Date(row.periodStart).toLocaleDateString("vi-VN")}: ${row.deliveredOriginals} đơn, ${row.warrantyCases} bảo hành`}>
        <div className="flex h-40 w-full max-w-12 items-end justify-center gap-1"><i className="w-2/5 rounded-t bg-emerald-500" style={{ height: `${Math.max(row.deliveredOriginals ? 4 : 0, row.deliveredOriginals / max * 100)}%` }} /><i className="w-2/5 rounded-t bg-amber-500" style={{ height: `${Math.max(row.warrantyCases ? 4 : 0, row.warrantyCases / max * 100)}%` }} /></div>
        <span className="max-w-full truncate text-[10px] text-slate-400">{new Date(row.periodStart).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}</span>
      </div>)}
    </div> : <p className="py-16 text-center text-sm text-slate-500">Chưa có dữ liệu trong khoảng thời gian này.</p>}
  </div>;
}
