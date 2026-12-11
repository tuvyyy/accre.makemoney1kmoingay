"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { InlineLoader } from "@/components/loading/InlineLoader";
import { preauthCsrfHeader } from "@/lib/client/csrf";

type PayOSCreatePaymentButtonProps = {
  orderCode: string;
  appearance?: "dark" | "paper";
  accessToken?: string | null;
};

export function PayOSCreatePaymentButton({ orderCode, appearance = "dark", accessToken }: PayOSCreatePaymentButtonProps) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isPending, startTransition] = useTransition();
  const busy = isCreating || isPending;
  const isPaper = appearance === "paper";

  async function createPayment() {
    setMessage("");
    setIsCreating(true);

    try {
      const csrfHeaders = await preauthCsrfHeader();
      const response = await fetch(`/api/orders/${orderCode}/payos/create-payment`, {
        method: "POST",
        headers: accessToken
          ? { ...csrfHeaders, "x-order-access-token": accessToken }
          : csrfHeaders,
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok) {
        setMessage(payload?.message || "Lỗi không tạo được QR thanh toán, vui lòng liên hệ admin.");
        return;
      }

      startTransition(() => router.refresh());
    } catch {
      setMessage("Lỗi không tạo được QR thanh toán, vui lòng liên hệ admin.");
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="grid gap-3">
      <button
        aria-busy={busy}
        className={`inline-flex h-12 items-center justify-center gap-2 rounded-md px-5 text-sm font-bold transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 ${
          isPaper ? "border border-[#874b35] bg-[#874b35] text-[#f1e5cf] hover:bg-[#2c231b]" : "bg-[#ff5c39] text-white"
        }`}
        disabled={busy}
        onClick={createPayment}
        type="button"
      >
        {busy ? <InlineLoader label="Đang tạo mã thanh toán" /> : null}
        {busy ? "Đang tạo mã thanh toán..." : "Tạo lại mã thanh toán"}
      </button>
      {message ? (
        <div
          role="alert"
          className={`rounded-md p-3 text-sm text-center ${
            isPaper
              ? "border border-[#c29b88]/50 bg-[#f7ede2] text-[#8c4037] font-medium"
              : "border border-red-500/30 bg-red-950/40 text-red-200"
          }`}
        >
          {message}
        </div>
      ) : null}
    </div>
  );
}
