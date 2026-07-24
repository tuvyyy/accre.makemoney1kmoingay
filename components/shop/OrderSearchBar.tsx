"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

export function OrderSearchBar({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = code.trim();

    if (normalizedCode) {
      router.push(`/order/${encodeURIComponent(normalizedCode)}`);
    }
  }

  return (
    <form
      className="group mx-auto grid max-w-4xl gap-3 rounded-[24px] border border-white/80 bg-white/90 p-2 shadow-[0_18px_55px_rgba(15,23,42,0.10)] backdrop-blur transition-all duration-200 ease-out focus-within:border-emerald-200 focus-within:ring-4 focus-within:ring-emerald-100/80 sm:grid-cols-[1fr_auto]"
      onSubmit={handleSubmit}
    >
      <div className="flex min-h-14 items-center gap-3 rounded-[18px] bg-slate-50/80 px-4 transition-all duration-200 ease-out group-focus-within:bg-white">
        <Search className="shrink-0 text-slate-400" size={19} />
        <input
          className="h-12 min-w-0 flex-1 bg-transparent text-base font-semibold text-slate-900 outline-none placeholder:text-slate-400"
          onChange={(event) => setCode(event.target.value)}
          placeholder="Nhập mã đơn hàng"
          value={code}
        />
      </div>
      <button
        className="inline-flex h-14 items-center justify-center gap-2 rounded-[18px] bg-slate-950 px-6 text-sm font-bold text-white shadow-[0_14px_30px_rgba(15,23,42,0.18)] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-emerald-600 hover:shadow-[0_18px_36px_rgba(16,185,129,0.24)]"
        type="submit"
      >
        <Search size={17} />
        Tra cứu
      </button>
    </form>
  );
}
