"use client";

import type { ActivityEventType } from "@/types/tracking";

const recentlySent = new Map<string, number>();
let requestQueue: Promise<void> = Promise.resolve();

function enqueueActivityRequest(send: () => Promise<unknown>) {
  requestQueue = requestQueue
    .then(async () => {
      await send();
    })
    .catch(() => undefined);
}

export function trackActivity(
  eventType: Exclude<ActivityEventType, "ORDER_CREATED" | "PAYMENT_SUCCESS">,
  input: { path?: string; productSlug?: string | null; source?: string } = {},
) {
  if (typeof window === "undefined") return;
  const path = input.path ?? window.location.pathname;
  if (path === "/admin" || path.startsWith("/admin/")) return;
  const key = `${eventType}:${path}:${input.productSlug ?? ""}`;
  const now = Date.now();
  if ((recentlySent.get(key) ?? 0) > now - 2_000) return;
  recentlySent.set(key, now);

  enqueueActivityRequest(() => fetch("/api/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventType,
        path,
        productSlug: input.productSlug ?? null,
        metadata: input.source ? { source: input.source } : undefined,
      }),
      credentials: "same-origin",
      keepalive: true,
    }));
}
