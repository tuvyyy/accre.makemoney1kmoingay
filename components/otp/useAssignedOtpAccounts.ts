"use client";
import { useEffect, useState } from "react";
import type { CustomerOtpGrant } from "@/lib/otp/grant-display";

export type OtpAccountSnapshot = { grants: CustomerOtpGrant[]; now: number };

export function useAssignedOtpAccounts(initial: OtpAccountSnapshot) {
  const [grants, setGrants] = useState(initial.grants);
  const [now, setNow] = useState(initial.now);
  const [refreshFailed, setRefreshFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let controller: AbortController | undefined;
    async function refresh() {
      if (document.visibilityState === "hidden" || controller) return;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 15_000);
      try {
        const response = await fetch("/api/otp/accounts", { cache: "no-store", signal: controller.signal });
        if (response.status === 401) { window.location.assign("/login"); return; }
        if (!response.ok) throw new Error("accounts");
        const data = await response.json();
        if (!Array.isArray(data.grants)) throw new Error("accounts");
        if (!disposed) { setGrants(data.grants); setNow(Date.now()); setRefreshFailed(false); }
      } catch {
        if (!disposed) setRefreshFailed(true);
      } finally {
        window.clearTimeout(timeout);
        controller = undefined;
      }
    }
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(() => { void refresh(); }, 60_000);
    const onFocus = () => { setNow(Date.now()); void refresh(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      disposed = true;
      window.clearInterval(clock); window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      controller?.abort();
    };
  }, []);
  return { grants, now, refreshFailed };
}
