"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Product } from "@/types";

export function useLiveProducts(initialProducts: Product[], enabled = true) {
  const [products, setProducts] = useState(initialProducts);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    initialProducts.length > 0 ? "ready" : "loading",
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const productsRef = useRef(initialProducts);

  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setIsRefreshing(true);
    const startedAt = Date.now();
    const abortController = new AbortController();
    const timeout = window.setTimeout(() => abortController.abort(), 10_000);
    try {
      const response = await fetch("/api/products", {
        cache: "no-store",
        signal: abortController.signal,
      });
      const payload = await response.json() as { data?: Product[] };
      if (!response.ok || !Array.isArray(payload.data)) throw new Error("Catalog refresh failed");
      productsRef.current = payload.data;
      setProducts(payload.data);
      setStatus("ready");
    } catch {
      // Keep the last good catalog visible during a transient rebuild or reconnect.
      if (productsRef.current.length === 0) setStatus("error");
    } finally {
      window.clearTimeout(timeout);
      const remaining = 400 - (Date.now() - startedAt);
      if (remaining > 0) await new Promise((resolve) => window.setTimeout(resolve, remaining));
      refreshingRef.current = false;
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    // A missing SSE revision must not leave an initially empty catalog loading.
    if (productsRef.current.length === 0) {
      queueMicrotask(() => { if (!disposed) void refresh(); });
    }
    let events: EventSource | undefined;
    let lastRevision: string | undefined;
    try {
      events = new EventSource("/api/products/stream");
      events.onmessage = ({ data }: MessageEvent<string>) => {
        // The first message establishes the baseline for a server-rendered catalog.
        const changed = lastRevision !== undefined && data !== lastRevision;
        lastRevision = data;
        if (changed && document.visibilityState === "visible") void refresh();
      };
      // EventSource reconnects by itself. Handling the event prevents devtools from
      // promoting a temporary webpack rebuild disconnect to an unhandled rejection.
      events.onerror = () => undefined;
    } catch {
      // The polling fallback below keeps the catalog live if SSE is unavailable.
    }
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const fallback = window.setInterval(onVisible, 15_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      events?.close();
      window.clearInterval(fallback);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, refresh]);

  return { isRefreshing, products, refresh, status };
}
