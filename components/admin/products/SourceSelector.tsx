"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { AdminProductView } from "@/types/products";
import type { Provider } from "@/types/providers";

export function SourceSelector({
  balanceLabels,
  onProvider,
  provider,
  providers,
  view,
}: {
  balanceLabels: Record<string, string | undefined>;
  onProvider: (provider: string) => void;
  provider: string;
  providers: Provider[];
  view: AdminProductView;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [query, setQuery] = useState("");
  const options = useMemo(() => {
    const available = providers.filter(
      (item) => !["OWN_STORE", "API_B", "MANUAL"].includes(item.code.toUpperCase()),
    );
    const needle = query.trim().toLocaleLowerCase("vi");
    const filtered = needle
      ? available.filter((item) => `${item.name} ${item.code}`.toLocaleLowerCase("vi").includes(needle))
      : available;
    return view === "SHOP"
      ? [{ code: "API_ONLY", name: "Tất cả nguồn API", type: "API" as const }, ...filtered]
      : filtered;
  }, [providers, query, view]);
  const selected = ["ALL", "API_ONLY", "OWN_STORE", "API_B", "MANUAL"].includes(provider.toUpperCase())
    ? { name: "Tất cả nguồn API" }
    : providers.find((item) => item.code === provider) ?? { name: provider };

  function select(code: string) {
    onProvider(code);
    setQuery("");
    detailsRef.current?.removeAttribute("open");
  }

  return <details className="group relative min-w-0" ref={detailsRef}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}
    onKeyDown={event => {
      if (event.key === "Escape") {
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }
    }}>
    <summary className="flex h-9 w-full cursor-pointer list-none items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-ink hover:border-slate-400 transition shadow-2xs">
      <span className="truncate">{selected.name}</span>
      <ChevronDown className="shrink-0 text-slate-400 transition group-open:rotate-180" size={14} />
    </summary>
    <div className="absolute left-0 top-11 z-40 w-[min(300px,calc(100vw-4rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
      <div className="relative border-b border-slate-200 p-2.5">
        <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
        <input
          aria-label="Tìm nguồn hàng"
          className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-slate-400"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Tìm nguồn hàng..."
          value={query}
        />
      </div>
      <div className="max-h-72 overflow-y-auto p-1.5">
        {options.map((item) => {
          const actual = providers.find((candidate) => candidate.code === item.code);
          const apiCount = providers.filter((candidate) => candidate.is_active && !["OWN_STORE", "API_B", "MANUAL"].includes(candidate.code.toUpperCase())).length;
          const secondary = item.code === "API_ONLY"
            ? `${apiCount} nguồn API đang kết nối`
            : actual?.type === "MANUAL"
              ? "Kho thủ công"
              : balanceLabels[item.code];
          const isSelected = provider === item.code || (item.code === "API_ONLY" && ["ALL", "API_ONLY"].includes(provider));
          return <button
            className={cn("flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left hover:bg-slate-50", isSelected && "bg-slate-50")}
            key={item.code}
            onClick={() => select(item.code)}
            type="button"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{item.name}</span>
              {secondary ? <span className="mt-0.5 block truncate text-xs text-slate-500">{secondary}</span> : null}
            </span>
            {isSelected ? <Check className="shrink-0 text-emerald-600" size={16} /> : null}
          </button>;
        })}
        {options.length === 0 ? <p className="px-3 py-6 text-center text-sm text-slate-400">Không tìm thấy nguồn.</p> : null}
      </div>
    </div>
  </details>;
}
