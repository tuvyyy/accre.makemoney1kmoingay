"use client";

import { Clock3 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

function formatRemaining(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;

  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function PaymentCountdown({
  createdAt,
  expiresAt: explicitExpiresAt,
  seconds = 180,
}: {
  createdAt: string;
  expiresAt?: string | null;
  seconds?: number;
}) {
  const expiresAt = useMemo(
    () => explicitExpiresAt
      ? new Date(explicitExpiresAt).getTime()
      : new Date(createdAt).getTime() + seconds * 1000,
    [createdAt, explicitExpiresAt, seconds],
  );
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)),
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemaining(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [expiresAt]);

  return (
    <div className="flex items-center justify-between gap-3 rounded-full border border-[#f4ecdc]/12 bg-[#f4ecdc]/10 px-3 py-1.5 text-[#f4ecdc]">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#f4ecdc]/70">
        <Clock3 size={14} />
        Giữ hàng đến khi hết giờ
      </div>
      <span className="rounded-full bg-[#0a0f1c] px-2.5 py-1 font-mono text-xs font-bold text-[#ff5c39]">
        {formatRemaining(remaining)}
      </span>
    </div>
  );
}
