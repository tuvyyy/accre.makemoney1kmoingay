"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

export function ProductPagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <div className="flex items-center gap-2"><button aria-label="Trang trước" className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 text-slate-500 disabled:opacity-40" disabled={page <= 1} onClick={() => onPage(Math.min(pages, page - 1))} type="button"><ChevronLeft size={16} /></button><span className="min-w-16 text-center text-xs text-slate-500">Trang {Math.min(page, pages)} / {pages}</span><button aria-label="Trang sau" className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 text-slate-500 disabled:opacity-40" disabled={page >= pages} onClick={() => onPage(page + 1)} type="button"><ChevronRight size={16} /></button></div>;
}
