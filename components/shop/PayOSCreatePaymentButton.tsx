"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { preauthCsrfHeader } from "@/lib/client/csrf";

export function PayOSCreatePaymentButton({ orderCode }: { orderCode: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  async function createPayment() {
    setMessage("");

    const response = await fetch(`/api/orders/${orderCode}/payos/create-payment`, {
      method: "POST",
      headers: await preauthCsrfHeader(),
    });
    const payload = await response.json();

    if (!response.ok || !payload.ok) {
      setMessage(payload.message ?? "Không thể tạo mã thanh toán.");
      return;
    }

    startTransition(() => router.refresh());
  }

  return (
    <div className="grid gap-3">
      <button
        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#ff5c39] px-5 text-sm font-bold text-white transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
        disabled={isPending}
        onClick={createPayment}
        type="button"
      >
        <RefreshCw className={isPending ? "animate-spin" : ""} size={16} />
        Tạo lại mã thanh toán
      </button>
      {message ? <p className="text-sm text-red-200">{message}</p> : null}
    </div>
  );
}
