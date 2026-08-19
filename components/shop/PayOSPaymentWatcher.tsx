"use client";

import { CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { InlineLoader } from "@/components/loading/InlineLoader";

export function PayOSPaymentWatcher({ orderCode }: { orderCode: string }) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [paid, setPaid] = useState(false);

  useEffect(() => {
    let stopped = false;
    let running = false;
    async function reconcile() {
      if (running || stopped) return;
      running = true;
      setChecking(true);
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(orderCode)}/payos/reconcile`, {
          method: "POST",
          headers: await preauthCsrfHeader(),
          cache: "no-store",
        });
        const payload = await response.json().catch(() => ({}));
        const status = payload.data?.status;
        if (response.ok && (status === "MATCHED" || status === "CHO_XU_LY_THU_CONG" || status === "DA_THANH_TOAN" || status === "DA_GIAO_HANG")) {
          setPaid(true);
          stopped = true;
          window.setTimeout(() => router.replace(`/order/${encodeURIComponent(orderCode)}`), 800);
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
    const timer = window.setInterval(reconcile, 5000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [orderCode, router]);

  return (
    <div aria-live="polite" className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold text-[#f4ecdc]/55">
      {paid ? <CheckCircle2 className="text-emerald-400" size={15} /> : <InlineLoader className={checking ? "text-[#d0ae72]" : "text-[#f1e5cf]/35"} label="Đang kiểm tra thanh toán" size={15} />}
      {paid ? "Đã nhận thanh toán, đang mở đơn hàng..." : "Tự động kiểm tra giao dịch mỗi 5 giây"}
    </div>
  );
}
