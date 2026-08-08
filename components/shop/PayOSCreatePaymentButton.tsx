"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { InlineLoader } from "@/components/loading/InlineLoader";

export function PayOSCreatePaymentButton({ orderCode }: { orderCode: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isPending, startTransition] = useTransition();
  const busy = isCreating || isPending;

  async function createPayment() {
    setMessage("");
    setIsCreating(true);

    try {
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
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="grid gap-3">
      <button
        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#ff5c39] px-5 text-sm font-bold text-white transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
        aria-busy={busy}
        disabled={busy}
        onClick={createPayment}
        type="button"
      >
        {busy ? <InlineLoader label="Đang tạo mã thanh toán" /> : null}
        {busy ? "Đang tạo mã thanh toán..." : "Tạo lại mã thanh toán"}
      </button>
      {message ? <p className="text-sm text-red-200">{message}</p> : null}
    </div>
  );
}
