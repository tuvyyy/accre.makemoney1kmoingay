"use client";

import {
  ArrowRight, Boxes, CircleUserRound, CreditCard, LoaderCircle, ReceiptText, Search, X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ADMIN_GLOBAL_SEARCH_MIN_LENGTH,
  type AdminGlobalSearchItem,
  type AdminGlobalSearchKind,
} from "@/lib/admin-global-search";
import { cn } from "@/lib/utils";

const groupDetails: Record<AdminGlobalSearchKind, {
  icon: typeof ReceiptText;
  label: string;
  tone: string;
}> = {
  ORDER: { icon: ReceiptText, label: "Đơn hàng", tone: "bg-blue-50 text-blue-700" },
  PAYMENT: { icon: CreditCard, label: "Thanh toán", tone: "bg-violet-50 text-violet-700" },
  PRODUCT: { icon: Boxes, label: "Sản phẩm", tone: "bg-emerald-50 text-emerald-700" },
  CUSTOMER: { icon: CircleUserRound, label: "Khách hàng", tone: "bg-amber-50 text-amber-700" },
};

const groupOrder: AdminGlobalSearchKind[] = ["ORDER", "PAYMENT", "PRODUCT", "CUSTOMER"];

function readableMeta(value: string | null) {
  if (!value) return null;
  const labels: Record<string, string> = {
    CHO_THANH_TOAN: "Chờ thanh toán",
    DA_THANH_TOAN: "Đã thanh toán",
    DANG_XU_LY: "Đang xử lý",
    DANG_GOI_API: "Đang giao tự động",
    DA_GIAO_HANG: "Đã giao hàng",
    LOI_API: "Đơn lỗi",
    CHO_XU_LY_THU_CONG: "Chờ admin giao",
    DA_HUY: "Đã hủy",
    DA_HOAN_TIEN: "Đã hoàn tiền",
    MATCHED: "Đã khớp",
    UNMATCHED: "Chưa khớp",
    AMOUNT_MISMATCH: "Sai số tiền",
    MULTIPLE_PAYMENT: "Thanh toán trùng",
    LATE_PAYMENT: "Thanh toán trễ",
  };
  return labels[value] ?? value.replaceAll("_", " ");
}

export function AdminGlobalSearch({ active = true }: { active?: boolean }) {
  const router = useRouter();
  const resultsId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<AdminGlobalSearchItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  const groups = useMemo(() => groupOrder.map((kind) => ({
    ...groupDetails[kind],
    items: items.map((item, index) => ({ index, item })).filter(({ item }) => item.kind === kind),
    kind,
  })).filter((group) => group.items.length), [items]);

  useEffect(() => {
    if (!active) return;
    function onShortcut(event: KeyboardEvent) {
      if (!rootRef.current?.getClientRects().length) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }
      if (event.key === "Escape") setOpen(false);
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onShortcut);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onShortcut);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [active]);

  useEffect(() => {
    const normalized = query.trim();
    if (normalized.length < ADMIN_GLOBAL_SEARCH_MIN_LENGTH) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/admin/search?q=${encodeURIComponent(normalized)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => null) as {
          data?: { items?: AdminGlobalSearchItem[] };
          message?: string;
          ok?: boolean;
        } | null;
        if (!response.ok || !payload?.ok) throw new Error(payload?.message ?? "Không thể tìm kiếm lúc này");
        if (!controller.signal.aborted) setItems(Array.isArray(payload.data?.items) ? payload.data.items : []);
      } catch (fetchError) {
        if (!(fetchError instanceof DOMException && fetchError.name === "AbortError")) {
          setItems([]);
          setError(fetchError instanceof Error ? fetchError.message : "Không thể tìm kiếm lúc này");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function goTo(item: AdminGlobalSearchItem) {
    setOpen(false);
    inputRef.current?.blur();
    router.push(item.href);
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && items.length) {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % items.length);
    } else if (event.key === "ArrowUp" && items.length) {
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + items.length) % items.length);
    } else if (event.key === "Enter" && items[activeIndex]) {
      event.preventDefault();
      goTo(items[activeIndex]);
    } else if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  }

  const normalizedLength = query.trim().length;

  return (
    <div className="relative w-full max-w-2xl" ref={rootRef}>
      <div className={cn(
        "relative flex h-10 items-center rounded-xl border bg-slate-50 transition",
        open ? "border-emerald-500 ring-2 ring-emerald-100/70" : "border-slate-200 hover:border-slate-300",
      )}>
        <Search aria-hidden="true" className="ml-3 shrink-0 text-slate-400" size={18} />
        <input
          aria-autocomplete="list"
          aria-controls={resultsId}
          aria-expanded={open}
          aria-label="Tìm kiếm toàn hệ thống"
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-base text-ink outline-none sm:text-sm"
          onChange={(event) => {
            const nextQuery = event.target.value;
            setQuery(nextQuery);
            setActiveIndex(0);
            setError("");
            if (nextQuery.trim().length < ADMIN_GLOBAL_SEARCH_MIN_LENGTH) {
              setItems([]);
              setLoading(false);
            }
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onInputKeyDown}
          placeholder="Tìm đơn hàng, khách hàng, sản phẩm…"
          title="Tìm mã đơn, email, SĐT, sản phẩm, mã PayOS hoặc mã đơn nguồn"
          ref={inputRef}
          role="combobox"
          value={query}
        />
        {loading ? <LoaderCircle aria-label="Đang tìm" className="mr-3 shrink-0 animate-spin text-blue-600" size={17} /> : null}
        {!loading && query ? (
          <button
            aria-label="Xóa nội dung tìm kiếm"
            className="mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={() => {
              setQuery("");
              setItems([]);
              inputRef.current?.focus();
            }}
            type="button"
          >
            <X size={16} />
          </button>
        ) : null}
        <kbd className="mr-2 hidden rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-500 sm:block">Ctrl K</kbd>
      </div>

      {open ? (
        <div
          className="absolute left-0 right-0 top-full z-[120] mt-2 max-h-[min(70dvh,38rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-2xl shadow-slate-900/15"
          id={resultsId}
          role="listbox"
        >
          {normalizedLength < ADMIN_GLOBAL_SEARCH_MIN_LENGTH ? (
            <div className="px-3 py-4">
              <p className="text-sm font-semibold text-ink">Tra cứu mọi dữ liệu từ một chỗ</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Nhập ít nhất 2 ký tự. Có thể dán nguyên mã PayOS hoặc mã đơn của nhà cung cấp.</p>
            </div>
          ) : error ? (
            <p className="px-3 py-6 text-center text-sm font-semibold text-red-700">{error}</p>
          ) : !loading && !items.length ? (
            <div className="px-3 py-7 text-center">
              <p className="text-sm font-semibold text-ink">Không tìm thấy kết quả</p>
              <p className="mt-1 text-xs text-slate-500">Kiểm tra lại mã hoặc thử một phần tên sản phẩm, email hay số điện thoại.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {groups.map((group) => {
                const Icon = group.icon;
                return (
                  <section key={group.kind}>
                    <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <Icon size={13} />{group.label}<span className="text-slate-400">{group.items.length}</span>
                    </div>
                    <div className="space-y-1">
                      {group.items.map(({ index, item }) => (
                        <button
                          aria-selected={activeIndex === index}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left transition",
                            activeIndex === index ? "bg-slate-100" : "hover:bg-slate-50",
                          )}
                          key={`${item.kind}-${item.id}`}
                          onClick={() => goTo(item)}
                          onMouseEnter={() => setActiveIndex(index)}
                          role="option"
                          type="button"
                        >
                          <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-md", group.tone)}><Icon size={17} /></span>
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-2">
                              <strong className="truncate text-sm text-ink">{item.title}</strong>
                              <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 sm:inline">Khớp: {item.matchedBy}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-slate-500">{item.subtitle || item.matchedBy}</span>
                          </span>
                          {item.meta ? <span className="hidden max-w-32 truncate text-xs font-semibold text-slate-500 md:block">{readableMeta(item.meta)}</span> : null}
                          <ArrowRight className="shrink-0 text-slate-400" size={15} />
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
