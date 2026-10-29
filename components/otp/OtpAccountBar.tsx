"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Clock3, LogOut, UserRound } from "lucide-react";
import { grantDisplay, type CustomerOtpGrant } from "@/lib/otp/grant-display";
import { cn } from "@/lib/utils";

export type OtpCustomerSummary = {
  name: string | null;
  grants: CustomerOtpGrant[];
  now: number;
};

export function OtpAccountBar({ initial, email, onSelect, onLogout, loggingOut, busy }: {
  initial: OtpCustomerSummary;
  email: string;
  onSelect: (email: string) => void;
  onLogout: () => void;
  loggingOut: boolean;
  busy: boolean;
}) {
  const [customer, setCustomer] = useState(initial);
  const [now, setNow] = useState(initial.now);
  const [refreshFailed, setRefreshFailed] = useState(false);

  useEffect(() => {
    let controller: AbortController | undefined;
    let disposed = false;
    async function refresh() {
      if (document.visibilityState === "hidden" || controller) return;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 15_000);
      try {
        const response = await fetch("/api/otp/accounts", { cache: "no-store", signal: controller.signal });
        if (response.status === 401) { window.location.assign("/login"); return; }
        if (!response.ok) throw new Error("refresh");
        const data = await response.json();
        if (!disposed) {
          setCustomer({ name: data.name, grants: data.grants, now: Date.now() });
          setNow(Date.now());
          setRefreshFailed(false);
        }
      } catch {
        if (!disposed) setRefreshFailed(true);
      } finally {
        window.clearTimeout(timeout);
        controller = undefined;
      }
    }
    const timer = window.setInterval(() => { setNow(Date.now()); void refresh(); }, 60_000);
    const onFocus = () => { setNow(Date.now()); void refresh(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      controller?.abort();
    };
  }, []);

  const normalizedEmail = email.trim().toLowerCase();
  const grant = normalizedEmail
    ? customer.grants.find(item => item.email.toLowerCase() === normalizedEmail)
    : customer.grants.find(item => grantDisplay(item, now).tone === "active" || grantDisplay(item, now).tone === "soon") ?? customer.grants[0];
  const status = grant ? grantDisplay(grant, now) : null;

  return (
    <section aria-label="Tài khoản và hạn sử dụng" className="mb-4 w-full overflow-hidden rounded-2xl border border-[rgba(230,185,105,0.35)] bg-[#1a140f]/95 text-[#f1e5cf] shadow-xl shadow-black/50">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#b8955b]/30 bg-[#b8955b]/10 text-[#d0ae72]">
            <UserRound size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#b6a084]">Tài khoản của bạn</p>
            <p className="truncate text-sm font-semibold" title={customer.name || undefined}>{customer.name || "Khách hàng"}</p>
          </div>
        </div>
        <button type="button" onClick={onLogout} disabled={loggingOut || busy}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#b8955b]/35 px-3 text-[11px] font-semibold text-[#e2d1b5] transition hover:border-[#d0ae72] hover:bg-[#b8955b]/10 disabled:opacity-50">
          <LogOut size={13} aria-hidden="true" />
          {loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}
        </button>
      </div>
      <div className="border-t border-[#b8955b]/20 bg-[#17130f]/45 px-4 py-3 sm:px-5">
        {customer.grants.length ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
            <div className="min-w-0 flex-1">
              <label htmlFor="otp-grant" className="mb-1 block text-[10px] text-[#b6a084]">Acc được cấp</label>
              <div className="relative">
                <select id="otp-grant" value={grant?.id || ""} disabled={busy}
                  onChange={event => { const selected = customer.grants.find(item => item.id === event.target.value); if (selected) onSelect(selected.email); }}
                  className="h-9 w-full min-w-0 appearance-none truncate rounded-lg border border-[#b8955b]/25 bg-[#17130f] pl-2.5 pr-8 text-xs text-[#e9d8b9] outline-none transition focus:border-[#d0ae72] focus:ring-2 focus:ring-[#b8955b]/20 disabled:opacity-50">
                  <option value="" disabled>Chọn acc để xem hạn dùng</option>
                  {customer.grants.map(item => <option key={item.id} value={item.id}>{item.email}</option>)}
                </select>
                <ChevronDown size={13} aria-hidden="true" className="pointer-events-none absolute right-2.5 top-3 text-[#b8955b]" />
              </div>
            </div>
            <div className="shrink-0 sm:text-right">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
                status?.tone === "active" ? "border-[#829d75]/30 bg-[#829d75]/10 text-[#c1d5ac]"
                : status?.tone === "soon" ? "border-[#d0ae72]/50 bg-[#d0ae72]/10 text-[#f1ce8f]"
                : status?.tone === "expired" ? "border-[#c78270]/40 bg-[#c78270]/10 text-[#efb2a3]"
                : "border-[#b8955b]/25 text-[#b6a084]")}>
                <Clock3 size={12} aria-hidden="true" />
                {status?.label || "Email chưa được cấp"}
              </span>
              {status?.deadline && <p className="mt-1.5 text-[10px] leading-relaxed text-[#b6a084]">Hết hạn: {status.deadline} (giờ VN)</p>}
              {(status?.tone === "soon" || status?.tone === "expired") && <a href="https://zalo.me/0368878419" target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[11px] text-[#d0ae72] underline underline-offset-4 hover:text-[#f1e5cf]">Liên hệ gia hạn</a>}
            </div>
          </div>
        ) : <p className="text-xs leading-relaxed text-[#b6a084]">Bạn chưa được cấp acc. Liên hệ shop để được cấp gói sử dụng.</p>}
        {refreshFailed && <p role="status" className="mt-2 text-[10px] text-[#d0ae72]">Chưa cập nhật được hạn dùng. Đang hiển thị thông tin gần nhất.</p>}
      </div>
    </section>
  );
}
