"use client";

import { useState } from "react";
import LegacyOtpLookup from "@/components/otp/LegacyOtpLookup";
import { VintageHeader } from "@/components/vintage/VintageHeader";
import { grantIsUsable } from "@/lib/otp/portal-policy";
import type { OtpAccountSnapshot } from "@/components/otp/useAssignedOtpAccounts";
import { cn } from "@/lib/utils";

// Local-only test harness: answers the OTP portal APIs in the browser with fake
// data so every state can be clicked through without a database.
export type PreviewState = "accounts" | "empty" | "limited" | "error";
const STATES: { id: PreviewState; label: string }[] = [
  { id: "accounts", label: "Có acc" },
  { id: "empty", label: "Chưa có acc" },
  { id: "limited", label: "Bị giới hạn" },
  { id: "error", label: "Lỗi" },
];
const preview = { state: "accounts" as PreviewState, grants: [] as OtpAccountSnapshot["grants"], installed: false };

function configurePreview(state: PreviewState, grants: OtpAccountSnapshot["grants"]) {
  preview.state = state;
  preview.grants = grants;
  if (preview.installed) return;
  preview.installed = true;
  const realFetch = window.fetch.bind(window);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
    if (!["/api/otp", "/api/otp/accounts", "/api/auth/logout"].includes(url.pathname)) return realFetch(input, init);
    await new Promise((resolve) => setTimeout(resolve, 600));
    if (url.pathname === "/api/otp/accounts") return json({ ok: true, grants: preview.state === "empty" ? [] : preview.grants });
    if (url.pathname === "/api/auth/logout") return json({ ok: false, message: "Preview" }, 500);
    if (preview.state === "limited") return json({ ok: false, message: "Đợi 8 giây rồi lấy lại nhé.", retryAfter: 8 }, 429);
    if (preview.state === "error") return json({ ok: false, message: "Không lấy được mã. Thử lại sau." }, 503);
    const fakeCode = () => String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
    return json({ ok: true, code: fakeCode(), nextCode: fakeCode(), period: 30,
      secondsRemaining: 30 - (Math.floor(Date.now() / 1000) % 30) });
  };
}

export function OtpPreviewHarness({ initialState, snapshot }: { initialState: PreviewState; snapshot: OtpAccountSnapshot }) {
  const [state, setState] = useState(initialState);
  // Configure before LegacyOtpLookup renders so its first request is answered.
  if (typeof window !== "undefined") configurePreview(state, snapshot.grants);
  const accounts = state === "empty" ? { ...snapshot, grants: [] } : snapshot;
  return (
    <>
      <LegacyOtpLookup key={state} authenticated initialAccounts={accounts}
        header={<VintageHeader currentPage="otp" customer={{ email: "khach@preview.test", name: "Khách preview",
          hasOtpAccess: accounts.grants.some((grant) => grantIsUsable(grant, accounts.now)) }} />} />
      <div className="fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 gap-1 rounded-full border border-[#d4b075]/30 bg-[#0f0c09]/95 p-1 text-[11px] shadow-lg">
        {STATES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setState(item.id);
              window.history.replaceState(null, "", item.id === "accounts" ? "/otp/preview" : `/otp/preview?state=${item.id}`);
            }}
            className={cn("whitespace-nowrap rounded-full px-2.5 py-1.5 font-medium transition-colors",
              state === item.id ? "bg-[#d4b075] text-[#181208]" : "text-[#d4b075] hover:bg-[#d4b075]/10")}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
