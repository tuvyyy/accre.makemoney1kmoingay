"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { csrfHeader } from "@/lib/client/csrf";

export function FulfillmentJobActions({
  jobId,
  status,
}: {
  jobId: string;
  status: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  async function processJob() {
    setMessage("");
    const response = await fetch(`/api/admin/fulfillment-jobs/${jobId}/process`, {
      headers: csrfHeader("admin_csrf"),
      method: "POST",
    });
    const payload = await response.json();

    setMessage(payload.result?.message ?? payload.message ?? "Đã gửi yêu cầu");

    if (response.ok) {
      startTransition(() => router.refresh());
    }
  }

  if (status !== "PENDING") {
    return <span className="text-xs text-slate-400">Không có thao tác</span>;
  }

  return (
    <div className="grid min-w-64 gap-2">
      <Button disabled={isPending} onClick={processJob}>
        <Play size={15} />
        Bắt đầu xử lý
      </Button>
      {message ? <p className="text-xs text-slate-500">{message}</p> : null}
    </div>
  );
}
