"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
  Mail,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  Clock,
  ChevronDown,
  LogOut,
} from "lucide-react";
import { AccReMark } from "@/components/brand/AccReLogo";
import { VintageFrame } from "@/components/vintage/VintageFrame";
import { OtpPreviewBanner } from "@/components/otp/OtpMaintenance";
import { useAssignedOtpAccounts, type OtpAccountSnapshot } from "@/components/otp/useAssignedOtpAccounts";
import { grantDisplay } from "@/lib/otp/grant-display";
import { customerPlanDisplay } from "@/lib/chatgpt-monitor/customer-plan-display";
import { grantIsUsable } from "@/lib/otp/portal-policy";
import loginStyles from "@/components/shop/login-screen.module.css";
import { csrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";

export default function PublicOtpLookupPage({
  authenticated = false,
  maintenancePreview = false,
  initialAccounts,
}: {
  authenticated?: boolean;
  maintenancePreview?: boolean;
  initialAccounts: OtpAccountSnapshot;
}) {
  const [selectedId, setSelectedId] = useState(() => initialAccounts.grants.find(grant =>
    grantIsUsable(grant, initialAccounts.now),
  )?.id ?? initialAccounts.grants[0]?.id ?? "");
  const { grants, now, refreshFailed } = useAssignedOtpAccounts(initialAccounts);
  const selectedGrant = selectedId
    ? grants.find(grant => grant.id === selectedId)
    : grants.find(grant => grantIsUsable(grant, now)) ?? grants[0];
  const email = selectedGrant?.email ?? "";
  const accountStatus = selectedGrant ? grantDisplay(selectedGrant, now) : null;
  const plusStatus = customerPlanDisplay(selectedGrant?.plus, now);
  const canUseAccount = Boolean(selectedGrant && grantIsUsable(selectedGrant, now));
  const [code, setCode] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [codeTimestamp, setCodeTimestamp] = useState<number>(0);
  const [cooldownRemaining, setCooldownRemaining] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastRequestedEmail, setLastRequestedEmail] = useState<string>("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);

  const changeAccount = (id: string) => {
    setSelectedId(id);
    setCode(null);
    setCodeTimestamp(0);
    setSecondsRemaining(0);
    setLastRequestedEmail("");
    setCopied(false);
    setError(null);
    setDropdownOpen(false);
    if (selectRef.current) {
      selectRef.current.value = id;
    }
  };

  // Close custom dropdown on outside click or escape key
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [dropdownOpen]);

  // Respect the current TOTP time window returned by the server.
  useEffect(() => {
    if (codeTimestamp === 0) return;

    const calculateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((codeTimestamp - Date.now()) / 1000));
      setSecondsRemaining(remaining);
      return remaining;
    };

    if (codeTimestamp <= Date.now()) return;

    const timer = setInterval(() => {
      const remaining = calculateRemaining();
      if (remaining <= 0) {
        clearInterval(timer);
      }
    }, 500);

    return () => clearInterval(timer);
  }, [codeTimestamp]);

  // Anti-spam button cooldown timer
  useEffect(() => {
    if (cooldownRemaining <= 0) return;

    const timer = setInterval(() => {
      setCooldownRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [cooldownRemaining]);

  const fetchOtp = async () => {
    if (cooldownRemaining > 0 || !canUseAccount) return;
    const emailToUse = email.trim();
    if (!emailToUse) {
      setError("Vui lòng chọn tài khoản đã được cấp.");
      selectRef.current?.focus();
      return;
    }

    if (selectedGrant) setSelectedId(selectedGrant.id);
    setLoading(true);
    setError(null);
    setCopied(false);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20_000);

    try {
      const res = await fetch("/api/otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authenticated ? csrfHeader("customer_csrf") : {}),
        },
        body: JSON.stringify({ email: emailToUse }),
        signal: controller.signal,
      });

      const data = await res.json();
      if (!res.ok) {
        setCode(null);
        setSecondsRemaining(0);
        setCodeTimestamp(0);
        if (authenticated && res.status === 401) {
          window.location.assign("/login");
          return;
        }
        if (res.status === 429) {
          const waitSec = Number(data.retryAfter) || 5;
          if (waitSec <= 10) {
            setCooldownRemaining(waitSec);
          }
          setError(data.message || `Vui lòng đợi ${waitSec} giây trước khi yêu cầu mã tiếp.`);
        } else {
          setError(data.message || "Không tìm thấy mã cho email này.");
        }
        return;
      }

      setCode(data.code);
      const remaining = Math.max(0, Math.min(300, Number(data.secondsRemaining) || 0));
      setSecondsRemaining(remaining);
      setCodeTimestamp(Date.now() + remaining * 1000);
      setLastRequestedEmail(emailToUse);
      setCooldownRemaining(5);
    } catch (requestError) {
      setCode(null);
      setSecondsRemaining(0);
      setCodeTimestamp(0);
      setError(
        requestError instanceof DOMException && requestError.name === "AbortError"
          ? "Hệ thống phản hồi chậm. Vui lòng thử lại."
          : "Lỗi kết nối máy chủ.",
      );
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  };

  const copyCode = async () => {
    if (!code || !canUseAccount) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const logout = async () => {
    setLoggingOut(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: csrfHeader("customer_csrf"),
      });
      if (!response.ok && response.status !== 401) throw new Error("logout");
      window.location.assign("/login");
    } catch {
      setError("Chưa thể đăng xuất. Vui lòng thử lại.");
      setLoggingOut(false);
    }
  };

  const progressPercent = Math.max(0, Math.min(100, (secondsRemaining / 30) * 100));

  return (
    <div
      className="relative min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 sm:p-6 select-none overflow-x-hidden"
      style={{
        backgroundColor: "#14100c",
        backgroundImage: `
          radial-gradient(circle at 50% 50%, rgba(215, 175, 100, 0.05), transparent 55%),
          linear-gradient(180deg, #18130e 0%, #120e0b 100%)
        `,
        fontFamily: 'var(--font-vintage-body), "Be Vietnam Pro", sans-serif',
      }}
    >
      {/* 4 Vintage Corners & Framing Lines (System Signature) */}
      <VintageFrame className={loginStyles.authFrame} />

      {/* Subtle Grain Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-[0.035]"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.88' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.7'/%3E%3C/svg%3E")`,
        }}
      />

      {/* Discrete Top-Right Logout Button for authenticated session */}
      {authenticated && (
        <div className="fixed top-4 right-4 z-40">
          <button
            type="button"
            onClick={logout}
            disabled={loggingOut || loading}
            aria-label="Đăng xuất"
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(215,175,100,0.3)] bg-[#1a140f]/80 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-[#d4b075] transition-all hover:border-[#d4b075] hover:bg-[#251d16] hover:text-[#f7eedf] disabled:opacity-50"
          >
            <LogOut size={13} className="text-[#d4b075]" />
            <span>{loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}</span>
          </button>
        </div>
      )}

      {/* Foreground Content Container */}
      <div className="relative z-10 flex w-full max-w-[680px] flex-col items-center">
        {/* Maintenance Banner */}
        {maintenancePreview && (
          <div className="mb-3 w-full">
            <OtpPreviewBanner />
          </div>
        )}

        {/* Main Glowing Floating Card Container */}
        <div className="relative w-full">
          {/* Top Center Vintage Filigree Crest */}
          <div className="absolute -top-[13px] sm:-top-[15px] left-1/2 -translate-x-1/2 z-20 pointer-events-none select-none">
            <Image
              src="/vintage-frame/ornament-top.png"
              alt=""
              width={96}
              height={23}
              className="w-[80px] sm:w-[92px] h-auto object-contain drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] opacity-90"
              priority
              unoptimized
            />
          </div>

          {/* Main Card with Subtle Warm Golden Border */}
          <div
            className="relative w-full rounded-2xl sm:rounded-3xl border transition-all duration-300"
            style={{
              borderColor: "rgba(215, 175, 100, 0.55)",
              backgroundColor: "rgba(20, 15, 12, 0.96)",
              boxShadow: `
                0 0 14px rgba(215, 175, 100, 0.16),
                0 20px 48px rgba(0, 0, 0, 0.65)
              `,
            }}
          >
            {/* Center Vertical Divider with Diamond Glyph (Desktop) */}
            <div className="hidden sm:flex absolute inset-y-6 left-1/2 -translate-x-1/2 flex-col items-center pointer-events-none z-10">
              <div className="flex-1 w-[1px] bg-gradient-to-b from-transparent via-[rgba(215,175,100,0.3)] to-[rgba(215,175,100,0.3)]" />
              <div className="my-1 flex items-center justify-center">
                <svg
                  width="16"
                  height="26"
                  viewBox="0 0 16 26"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="text-[#d4b075]"
                >
                  <path d="M8 0L8 4M8 22L8 26" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
                  <path d="M8 4L15 13L8 22L1 13Z" stroke="currentColor" strokeWidth="1.2" fill="#18130e" />
                  <path d="M8 8L12 13L8 18L4 13Z" stroke="currentColor" strokeWidth="0.9" fill="none" strokeOpacity="0.7" />
                  <circle cx="8" cy="13" r="1.2" fill="currentColor" />
                </svg>
              </div>
              <div className="flex-1 w-[1px] bg-gradient-to-t from-transparent via-[rgba(215,175,100,0.3)] to-[rgba(215,175,100,0.3)]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 items-stretch">
              {/* Left Column: Brand Header, Email Input & "Lấy mã" Button */}
              <div className="flex flex-col justify-between p-5 sm:p-7 space-y-4 sm:space-y-6">
                <div className="space-y-4">
                  {/* Brand Header */}
                  <div className="flex items-center gap-3">
                    <AccReMark className="h-10 w-10 sm:h-11 sm:w-11 rounded-full shrink-0 shadow-sm ring-1 ring-[#d4b075]/40" />
                    <h1
                      className="text-lg sm:text-2xl font-bold tracking-tight text-[#f7eedf]"
                      style={{ fontFamily: 'var(--font-vintage-heading), "Cinzel", "Playfair Display", Georgia, serif' }}
                    >
                      Mã OTP
                    </h1>
                  </div>

                  {/* Inline Error Banner */}
                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-[rgba(167,92,81,0.65)] bg-[rgba(167,92,81,0.2)] p-2.5 sm:p-3 text-[11px] sm:text-xs text-[#f7b4a8]"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e58778]" />
                      <span className="flex-1 leading-snug break-words">{error}</span>
                    </div>
                  )}

                  {/* Accounts assigned to this customer with luxury custom dropdown */}
                  <div ref={dropdownRef} className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3 sm:pl-3.5 text-[#d4b075]">
                      <Mail className="h-4 w-4" />
                    </div>

                    {/* Underlying accessible select that intercepts mouse & touch to trigger custom dropdown */}
                    <select
                      ref={selectRef}
                      id="account-email"
                      aria-label="Tài khoản lấy OTP"
                      value={selectedGrant?.id ?? ""}
                      disabled={loading || grants.length === 0}
                      onChange={(event) => changeAccount(event.target.value)}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        if (!loading && grants.length > 0) {
                          setDropdownOpen((prev) => !prev);
                        }
                      }}
                      onTouchEnd={(event) => {
                        event.preventDefault();
                        if (!loading && grants.length > 0) {
                          setDropdownOpen((prev) => !prev);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
                          event.preventDefault();
                          setDropdownOpen((prev) => !prev);
                        }
                      }}
                      className={cn(
                        "h-11 sm:h-12 w-full min-w-0 cursor-pointer appearance-none truncate rounded-xl sm:rounded-2xl border pl-10 pr-9 text-xs sm:text-sm outline-none transition-all disabled:opacity-60 disabled:cursor-not-allowed",
                        dropdownOpen
                          ? "border-[#d4b075] bg-[#1a140f] text-[#fce9c4] shadow-[0_0_14px_rgba(215,175,100,0.25)] ring-1 ring-[#d4b075]/30"
                          : "border-[#d7af64]/35 bg-[#120e0b] text-[#f7eedf] hover:border-[#d4b075]/60 hover:bg-[#16110d] focus:border-[#d4b075] focus:ring-1 focus:ring-[#d4b075]/25",
                      )}
                    >
                      <option value="" disabled>
                        {grants.length ? "Chọn tài khoản đã cấp" : "Chưa được cấp tài khoản"}
                      </option>
                      {grants.map((grant) => (
                        <option key={grant.id} value={grant.id}>
                          {grant.email}
                        </option>
                      ))}
                    </select>

                    {grants.length > 1 && (
                      <ChevronDown
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#d4b075] transition-transform duration-200",
                          dropdownOpen && "rotate-180 text-[#e7c688]",
                        )}
                      />
                    )}

                    {/* Custom Luxury Dropdown Popup Menu */}
                    {dropdownOpen && grants.length > 0 && (
                      <div
                        role="listbox"
                        aria-label="Danh sách tài khoản"
                        style={{
                          backgroundColor: "#1a140f",
                          borderColor: "rgba(215, 175, 100, 0.55)",
                          boxShadow: "0 20px 48px rgba(0, 0, 0, 0.95), 0 0 20px rgba(215, 175, 100, 0.18)",
                        }}
                        className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl sm:rounded-2xl border p-1.5 animate-in fade-in zoom-in-95 duration-150"
                      >
                        <div className="flex items-center justify-between border-b border-[rgba(215,175,100,0.18)] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#b8955b]">
                          <span>Tài khoản của bạn ({grants.length})</span>
                          <span className="text-[#8f7d6a] font-normal normal-case">Nhấn để chọn</span>
                        </div>
                        <div className="max-h-60 space-y-1.5 overflow-y-auto pt-1.5 scrollbar-thin scrollbar-thumb-[#d4b075]/30">
                          {grants.map((grant) => {
                            const isSelected = grant.id === selectedGrant?.id;
                            const grantStatus = grantDisplay(grant, now);
                            return (
                              <button
                                key={grant.id}
                                role="option"
                                aria-selected={isSelected}
                                type="button"
                                onClick={() => changeAccount(grant.id)}
                                className={cn(
                                  "group flex w-full flex-col gap-1 rounded-xl p-2.5 text-left transition-all",
                                  isSelected
                                    ? "border border-[rgba(215,175,100,0.55)] bg-[rgba(215,175,100,0.18)] shadow-[inset_0_0_10px_rgba(215,175,100,0.12)]"
                                    : "border border-[rgba(215,175,100,0.12)] bg-[#14100c]/80 hover:border-[rgba(215,175,100,0.35)] hover:bg-[rgba(215,175,100,0.08)]",
                                )}
                              >
                                <div className="flex w-full items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span
                                      className={cn(
                                        "h-2 w-2 shrink-0 rounded-full",
                                        grantStatus.tone === "active"
                                          ? "bg-[#829d75]"
                                          : grantStatus.tone === "soon"
                                          ? "bg-[#d4b075]"
                                          : "bg-[#c78270]",
                                      )}
                                    />
                                    <span
                                      className={cn(
                                        "truncate text-xs font-mono font-medium",
                                        isSelected ? "text-[#fce9c4] font-semibold" : "text-[#e8dac1]",
                                      )}
                                    >
                                      {grant.email}
                                    </span>
                                  </div>
                                  {isSelected && (
                                    <Check className="h-4 w-4 shrink-0 text-[#d4b075]" />
                                  )}
                                </div>
                                <div className="flex items-center justify-between pl-4 text-[11px]">
                                  <span
                                    className={cn(
                                      "font-medium",
                                      grantStatus.tone === "active"
                                        ? "text-[#bdcfa9]"
                                        : grantStatus.tone === "soon"
                                        ? "text-[#e7c688]"
                                        : grantStatus.tone === "expired"
                                        ? "text-[#efb2a3]"
                                        : "text-[#a99579]",
                                    )}
                                  >
                                    {grantStatus.label}
                                  </span>
                                  {grantStatus.deadline && (
                                    <span className="text-[10px] text-[#8f7d6a]">
                                      Hạn: {grantStatus.deadline}
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  <div role="status" aria-live="polite" className="space-y-1">
                    <p className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                      accountStatus?.tone === "active" ? "border-[#829d75]/25 bg-[#829d75]/10 text-[#bdcfa9]"
                      : accountStatus?.tone === "soon" ? "border-[#d4b075]/35 bg-[#d4b075]/10 text-[#e7c688]"
                      : accountStatus?.tone === "expired" ? "border-[#c78270]/30 bg-[#c78270]/10 text-[#efb2a3]"
                      : "border-[#d4b075]/20 text-[#a99579]")}>
                      <Clock size={12} aria-hidden="true" />
                      {accountStatus ? `${accountStatus.label}${["active", "soon", "expired"].includes(accountStatus.tone) ? " sử dụng" : ""}` : grants.length ? "Chọn tài khoản để xem hạn dùng" : "Liên hệ shop để được cấp tài khoản"}
                    </p>
                    {plusStatus && (
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium",
                          plusStatus.tone === "active" ? "border-[#829d75]/25 bg-[#829d75]/10 text-[#bdcfa9]"
                          : plusStatus.tone === "expired" ? "border-[#c78270]/30 bg-[#c78270]/10 text-[#efb2a3]"
                          : "border-[#d4b075]/20 text-[#a99579]")}>
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                          {plusStatus.label}
                        </span>
                        <span className="text-[10px] text-[#8f7d6a]">{plusStatus.checked}</span>
                      </p>
                    )}
                    {refreshFailed && <p className="text-[10px] text-[#a99579]">Chưa cập nhật được hạn dùng. Đang hiển thị thông tin gần nhất.</p>}
                  </div>
                </div>

                {/* Action Button: "Lấy mã" */}
                <div className="pt-2 sm:pt-4 mt-auto">
                  <button
                    type="button"
                    onClick={() => fetchOtp()}
                    disabled={loading || !email.trim() || !canUseAccount || cooldownRemaining > 0}
                    className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold tracking-wide transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                    style={{
                      color: "#181208",
                      background: "linear-gradient(135deg, #e7c688 0%, #d4a75c 100%)",
                      boxShadow: "0 2px 8px rgba(0, 0, 0, 0.3)",
                      border: "1px solid rgba(215, 175, 100, 0.35)",
                    }}
                  >
                    {cooldownRemaining > 0 ? (
                      <>
                        <Clock className="h-4 w-4 text-[#181208]" />
                        <span>Đợi ({cooldownRemaining}s)</span>
                      </>
                    ) : loading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin text-[#181208]" />
                        <span>Đang lấy...</span>
                      </>
                    ) : (
                      <span>Lấy mã</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Center Divider for Mobile (Stacked) */}
              <div className="sm:hidden flex items-center justify-center my-1 relative px-8 pointer-events-none">
                <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-[rgba(215,175,100,0.3)] to-[rgba(215,175,100,0.3)]" />
                <div className="mx-2 flex items-center justify-center">
                  <svg
                    width="26"
                    height="16"
                    viewBox="0 0 26 16"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="text-[#d4b075]"
                  >
                    <path d="M0 8L4 8M22 8L26 8" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
                    <path d="M4 8L13 1L22 8L13 15Z" stroke="currentColor" strokeWidth="1.2" fill="#18130e" />
                    <path d="M8 8L13 4L18 8L13 12Z" stroke="currentColor" strokeWidth="0.9" fill="none" strokeOpacity="0.7" />
                    <circle cx="13" cy="8" r="1.2" fill="currentColor" />
                  </svg>
                </div>
                <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-[rgba(215,175,100,0.3)] to-[rgba(215,175,100,0.3)]" />
              </div>

              {/* Right Column: OTP Display Box & "Sao chép" Button */}
              <div
                className="flex flex-col justify-between p-5 sm:p-7 space-y-4 sm:space-y-6 rounded-b-2xl sm:rounded-b-none sm:rounded-r-3xl"
                style={{ backgroundColor: "rgba(18, 14, 11, 0.45)" }}
              >
                <div className="space-y-3">
                  {/* Account identifier (if available) */}
                  {lastRequestedEmail ? (
                    <div
                      className="flex h-5 items-center justify-center truncate text-center font-mono text-[11px] sm:text-xs font-semibold text-[#d0ae72]/85"
                      title={lastRequestedEmail}
                    >
                      {lastRequestedEmail}
                    </div>
                  ) : (
                    <div className="h-5" />
                  )}

                  {/* Digits Display Panel */}
                  <div
                    className="rounded-xl sm:rounded-2xl border px-4 py-4 sm:py-5 text-center select-all shadow-inner"
                    style={{
                      backgroundColor: "rgba(14, 11, 9, 0.96)",
                      borderColor: "rgba(215, 175, 100, 0.22)",
                    }}
                  >
                    {code && canUseAccount ? (
                      <>
                        {/* 6-Digit Display */}
                        <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 font-mono">
                          <span
                            className={cn(
                              "text-2xl sm:text-3xl font-bold tracking-wider transition-colors duration-300",
                              secondsRemaining > 0 ? "text-[#fce9c4]" : "text-[#e58778]",
                            )}
                            style={{
                              textShadow: secondsRemaining > 0
                                ? "0 0 8px rgba(215, 175, 100, 0.25)"
                                : "none",
                            }}
                          >
                            {code.slice(0, 3)}
                          </span>
                          <span className="text-xl sm:text-2xl font-bold text-[#d4b075]">·</span>
                          <span
                            className={cn(
                              "text-2xl sm:text-3xl font-bold tracking-wider transition-colors duration-300",
                              secondsRemaining > 0 ? "text-[#fce9c4]" : "text-[#e58778]",
                            )}
                            style={{
                              textShadow: secondsRemaining > 0
                                ? "0 0 8px rgba(215, 175, 100, 0.25)"
                                : "none",
                            }}
                          >
                            {code.slice(3, 6)}
                          </span>
                        </div>

                        {/* Mini Countdown Progress Bar */}
                        <div className="mt-2.5 sm:mt-3 px-1 space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(215,175,100,0.18)]">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-1000 ease-linear",
                                secondsRemaining > 10
                                  ? "bg-gradient-to-r from-[#536952] to-[#7a9c78]"
                                  : secondsRemaining > 5
                                  ? "bg-gradient-to-r from-[#b8955b] to-[#e7c890]"
                                  : "bg-gradient-to-r from-[#875039] to-[#c45b4c]",
                              )}
                              style={{ width: `${progressPercent}%` }}
                            />
                          </div>
                          <div
                            className={cn(
                              "flex items-center justify-center gap-1 font-mono text-[11px] sm:text-xs",
                              secondsRemaining > 0 ? "text-[#d4bd98]" : "text-[#e58778] font-bold",
                            )}
                          >
                            <Clock className="h-3 w-3 text-[#d4b075]" />
                            <span>{secondsRemaining > 0 ? `${secondsRemaining}s` : "Hết hạn"}</span>
                          </div>
                        </div>
                      </>
                    ) : (
                      /* Initial Placeholder matching reference image: · · · · · · and Chờ lấy mã */
                      <div className="py-2.5 sm:py-3.5 space-y-2">
                        <div className="flex items-center justify-center gap-2 sm:gap-2.5 text-[#d0ae72]/50">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/50" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/50" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/50" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/50" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/50" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#d0ae72]/50" />
                        </div>
                        <div className="font-mono text-xs sm:text-sm text-[#9c8973] font-medium tracking-wide">
                          Chờ lấy mã
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Button: "Sao chép" (Matches Height & Radius of "Lấy mã") */}
                <div className="pt-2 sm:pt-4 mt-auto">
                  <button
                    type="button"
                    onClick={copyCode}
                    disabled={!code || !canUseAccount || secondsRemaining <= 0}
                    className={cn(
                      "flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-semibold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40",
                      !code
                        ? "border border-[rgba(215,175,100,0.25)] bg-[#1b1510]/80 text-[#8f7d6a]"
                        : copied
                        ? "border border-[rgba(100,119,91,0.8)] bg-[#536952] text-[#f7eedf] shadow-sm"
                        : "border border-[rgba(215,175,100,0.35)] bg-[#251d16] hover:bg-[#2e241c] hover:border-[#d4b075] text-[#d4b075] shadow-sm",
                    )}
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4 text-white" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-[#d4b075]" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Support Pill: Zalo 0368878419 */}
        <footer id="support" className="mt-6 sm:mt-7 text-center">
          <a
            href="https://zalo.me/0368878419"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-[rgba(215,175,100,0.35)] bg-[#1b1510]/90 px-5 py-2 text-xs sm:text-sm font-semibold text-[#d4b075] shadow-md backdrop-blur-md transition-all hover:border-[#d4b075] hover:bg-[#251d16] hover:text-[#f7eedf]"
          >
            <span className="h-2 w-2 rounded-full bg-[#d4b075]" />
            <span className="text-[#cfbaa0] font-normal">Support:</span>
            <strong className="font-mono tracking-wide underline underline-offset-4 decoration-[#d4b075]/60 hover:decoration-[#d4b075]">
              0368878419
            </strong>
          </a>
        </footer>
      </div>
    </div>
  );
}
