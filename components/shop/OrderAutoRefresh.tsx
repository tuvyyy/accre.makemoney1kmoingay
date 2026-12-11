"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-reads the order every few seconds so a paid order moves on to "Hoàn tất" by itself. */
export function OrderAutoRefresh({ intervalMs = 8000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, router]);
  return null;
}
