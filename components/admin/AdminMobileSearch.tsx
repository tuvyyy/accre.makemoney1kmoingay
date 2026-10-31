"use client";

import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { AdminGlobalSearch } from "./AdminGlobalSearch";

export function AdminMobileSearch() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  function close() {
    dialogRef.current?.close();
    setOpen(false);
  }

  return <>
    <button
      type="button"
      aria-label="Mở tìm kiếm quản trị"
      className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/[0.04] text-white hover:bg-white/10"
      onClick={() => {
        setOpen(true);
        dialogRef.current?.showModal();
        dialogRef.current?.querySelector("input")?.focus();
      }}
    ><Search size={21} /></button>
    <dialog
      ref={dialogRef}
      aria-labelledby="admin-mobile-search-title"
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-full max-w-none border-0 bg-cloud p-4 text-slate-900 backdrop:bg-slate-950/50"
      onClose={() => setOpen(false)}
      onClick={event => {
        if ((event.target as HTMLElement).closest('[role="option"]')) close();
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="admin-mobile-search-title" className="text-base font-bold">Tìm kiếm quản trị</h2>
        <button type="button" aria-label="Đóng tìm kiếm" className="grid h-11 w-11 place-items-center rounded-lg border border-slate-200 bg-white" onClick={close}><X size={22} /></button>
      </div>
      <AdminGlobalSearch active={open} />
    </dialog>
  </>;
}
