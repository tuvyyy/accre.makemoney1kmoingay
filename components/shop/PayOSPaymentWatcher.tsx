"use client";

import { CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { preauthCsrfHeader } from "@/lib/client/csrf";

type PayOSPaymentWatcherProps = {
  orderCode: string;
  appearance?: "dark" | "paper";
  accessToken?: string | null;
};

export function PayOSPaymentWatcher({ orderCode, appearance = "dark", accessToken }: PayOSPaymentWatcherProps) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [paid, setPaid] = useState(false);
  const isPaper = appearance === "paper";

  useEffect(() => {
    let stopped = false;
    let running = false;

    async function reconcile() {
      if (running || stopped) return;
      running = true;
      setChecking(true);
      try {
        const csrfHeaders = await preauthCsrfHeader();
        const response = await fetch(`/api/orders/${encodeURIComponent(orderCode)}/payos/reconcile`, {
          method: "POST",
          headers: accessToken
            ? { ...csrfHeaders, "x-order-access-token": accessToken }
            : csrfHeaders,
          cache: "no-store",
        });
        const payload = await response.json().catch(() => ({}));
        const status = payload.data?.status;
        if (
          response.ok &&
          (status === "MATCHED" || status === "CHO_XU_LY_THU_CONG" || status === "DA_THANH_TOAN" || status === "DA_GIAO_HANG")
        ) {
          setPaid(true);
          stopped = true;
          window.setTimeout(() => router.refresh(), 800);
        } else if (response.ok && (status === "EXPIRED" || status === "DA_HUY" || status === "CANCELLED")) {
          stopped = true;
          router.refresh();
        }
      } finally {
        running = false;
        if (!stopped) setChecking(false);
      }
    }

    void reconcile();
    const timer = window.setInterval(reconcile, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [accessToken, orderCode, router]);

  return (
    <div
      aria-live="polite"
      className={`mt-3 flex items-center justify-center gap-2 text-xs font-semibold ${
        isPaper ? "text-[#6d5947]" : "text-[#f4ecdc]/55"
      }`}
    >
      {paid ? (
        <CheckCircle2 className={isPaper ? "text-[#536952]" : "text-emerald-400"} size={15} />
      ) : (
        <InlineLoader
          className={checking ? (isPaper ? "text-[#874b35]" : "text-[#d0ae72]") : isPaper ? "text-[#9a8064]" : "text-[#f1e5cf]/35"}
          label="Đang kiểm tra thanh toán"
          size={15}
        />
      )}
      {paid ? "Đã nhận thanh toán, đang mở đơn hàng..." : "Tự động kiểm tra giao dịch mỗi 3 giây"}
    </div>
  );
}
