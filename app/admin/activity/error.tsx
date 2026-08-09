"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

export default function AdminActivityError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="rounded-lg border border-red-200 bg-white p-8 text-center shadow-soft">
      <AlertTriangle className="mx-auto text-red-600" size={30} />
      <h1 className="mt-3 text-xl font-bold text-slate-950">Không tải được dữ liệu theo dõi</h1>
      <p className="mt-2 text-sm text-slate-500">Vui lòng kiểm tra kết nối database hoặc thử tải lại.</p>
      <button className="mx-auto mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-slate-900 px-4 text-sm font-semibold text-white" onClick={reset} type="button"><RefreshCw size={16} /> Thử lại</button>
    </section>
  );
}
