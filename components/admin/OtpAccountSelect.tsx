"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, LoaderCircle, X } from "lucide-react";
import type { PortalAccountOption } from "@/types/otp-portal";

type Result = { query: string; items: PortalAccountOption[]; hasMore: boolean; error: string };

export function OtpAccountSelect({ value, onSelect, disabled }: {
  value: PortalAccountOption | null;
  onSelect: (value: PortalAccountOption | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [revision, setRevision] = useState(0);
  const search = query.trim();
  const current = result?.query === search ? result : null;
  const items = current?.items || [];
  const expanded = open && !disabled;

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/otp/accounts/options?${new URLSearchParams({ search })}`, {
          cache: "no-store", signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "Không tải được danh sách acc.");
        if (!controller.signal.aborted)
          setResult({ query: search, items: body.items, hasMore: body.hasMore, error: "" });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ query: search, items: [], hasMore: false,
            error: error instanceof Error ? error.message : "Không tải được danh sách acc." });
      }
    }, search ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [expanded, search, revision]);

  function choose(item: PortalAccountOption) {
    onSelect(item);
    setQuery(item.email);
    setOpen(false);
  }

  function openList() {
    if (!open) { setResult(null); setActive(0); setOpen(true); }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openList();
      else if (items.length) setActive(index => (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
    } else if (event.key === "Enter" && expanded) {
      event.preventDefault();
      if (items[active]) choose(items[active]);
    } else if (event.key === "Escape" && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className="relative space-y-1" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <label htmlFor={id} className="block text-xs">Email acc cấp cho khách</label>
      <div className="relative">
        <input ref={input} id={id} role="combobox" aria-autocomplete="list"
          aria-expanded={expanded} aria-controls={`${id}-options`}
          aria-activedescendant={expanded && items[active] ? `${id}-option-${active}` : undefined}
          aria-describedby={`${id}-hint`} autoComplete="off" spellCheck={false}
          disabled={disabled} value={query} onFocus={openList} onKeyDown={onKeyDown}
          onChange={event => {
            setQuery(event.target.value); onSelect(null); setResult(null); setActive(0); setOpen(true);
          }}
          placeholder="Chọn hoặc tìm email trong kho OTP…"
          className="w-full rounded-md border border-slate-300 bg-white py-2 pl-3 pr-16 text-sm text-slate-900 outline-none focus:border-slate-600 disabled:bg-slate-50 disabled:opacity-60"
        />
        <div className="absolute inset-y-0 right-2 flex items-center gap-1">
          {query && <button type="button" aria-label="Xóa acc đã chọn" disabled={disabled}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
            onClick={() => { setQuery(""); onSelect(null); setResult(null); setActive(0); setOpen(true); input.current?.focus(); }}>
            <X size={14} />
          </button>}
          <button type="button" aria-label="Mở danh sách acc đang hoạt động" disabled={disabled}
            tabIndex={-1} className="rounded p-1 text-slate-500 hover:bg-slate-100"
            onClick={() => { input.current?.focus(); openList(); }}>
            <ChevronDown size={16} />
          </button>
        </div>
      </div>
      <p id={`${id}-hint`} className="text-xs text-slate-500">
        {value ? "Đã chọn acc trong kho." : "Chỉ hiển thị acc đang hoạt động. Gõ email để tìm, rồi chọn một acc."}
      </p>
      {expanded && <div className="absolute left-0 right-0 top-[3.9rem] z-30 overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg">
        <div role="listbox" id={`${id}-options`} aria-label="Acc OTP đang hoạt động"
          aria-busy={!current} className="max-h-60 overflow-y-auto">
          {items.map((item, index) => <div key={item.id} id={`${id}-option-${index}`}
            role="option" aria-selected={value?.id === item.id}
            onMouseDown={event => event.preventDefault()}
            onClick={() => choose(item)} onMouseMove={() => setActive(index)}
            className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm ${active === index ? "bg-slate-100" : "hover:bg-slate-50"}`}>
            <span className="min-w-0 flex-1">
              <span className="block break-all font-medium text-slate-900">{item.email}</span>
              {item.label && <span className="block truncate text-xs text-slate-500">{item.label}</span>}
            </span>
            {value?.id === item.id && <Check size={16} className="shrink-0 text-emerald-600" />}
          </div>)}
        </div>
        {!current && <p role="status" className="flex items-center gap-2 p-3 text-sm text-slate-500"><LoaderCircle size={15} className="animate-spin" />Đang tìm acc…</p>}
        {current?.error && <div role="alert" className="space-y-2 p-3 text-sm text-rose-700">
          <p>{current.error}</p>
          <button type="button" className="font-semibold underline" onClick={() => { setResult(null); setRevision(n => n + 1); }}>Thử lại</button>
        </div>}
        {current && !current.error && !items.length && <p role="status" className="p-3 text-sm text-slate-500">
          {search ? "Không có acc đang hoạt động khớp email này." : "Kho chưa có acc đang hoạt động."}
        </p>}
        {current?.hasMore && <p className="border-t px-3 py-2 text-xs text-slate-500">Hiện 30 acc đầu tiên. Gõ thêm ký tự để tìm chính xác hơn.</p>}
      </div>}
    </div>
  );
}
