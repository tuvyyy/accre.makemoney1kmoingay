"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { filterAdminProducts } from "@/lib/admin-product-search";
import type { AdminProductListQuery, AdminProductListResult } from "@/types/products";

const SNAPSHOT = "/api/admin/products?snapshot=1";
const FRESH_MS = 20_000;

function pageUrl({ view, providerCode, status, query, page, pageSize }: AdminProductListQuery) {
  const params = new URLSearchParams({ page: String(page), page_size: String(pageSize), status, view });
  if (providerCode) params.set("provider_code", providerCode);
  if (query.trim()) params.set("q", query.trim());
  return "/api/admin/products?" + params;
}

// Scope the catalog to the mounted admin screen. The server-rendered page
// remains usable while the one shared search snapshot loads in the background.
export function useAdminProductList(
  initial: AdminProductListResult,
  initialError: boolean,
  filters: AdminProductListQuery,
) {
  const key = pageUrl(filters);
  const [source, setData] = useState(initial);
  const [loaded, setLoaded] = useState(key);
  const [errorKey, setErrorKey] = useState(initialError ? key : "");
  const [paged, setPaged] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const request = useRef<AbortController | null>(null);
  const expires = useRef(0);
  const activeKey = useRef(key);
  const url = paged ? key : SNAPSHOT;

  const loadCurrent = useCallback(async (force = false) => {
    if (request.current && !force) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setRevalidating(true);
    setErrorKey("");
    try {
      const response = await fetch(url, {
        cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      if (!response.ok) throw new Error("Product request failed");
      const value: AdminProductListResult | null = (await response.json()).data;
      if (controller.signal.aborted) return;
      if (!value || !Array.isArray(value.items) || (url === SNAPSHOT && value.items.length !== value.total)) {
        throw new Error("Incomplete product list");
      }
      expires.current = Date.now() + FRESH_MS;
      setData(value);
      setLoaded(url);
    } catch {
      if (controller.signal.aborted) return;
      if (url === SNAPSHOT) {
        // An oversized catalog or failed prefetch can still use the paginated API.
        setPaged(true);
        setLoaded("");
      } else setErrorKey(url);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setRevalidating(false);
      }
    }
  }, [url]);

  useEffect(() => {
    activeKey.current = key;
    const timer = window.setTimeout(() => {
      if (paged || Date.now() >= expires.current) void loadCurrent();
    }, paged ? 140 : 0);
    return () => window.clearTimeout(timer);
  }, [key, paged, loadCurrent]);

  // A new paginated search cancels the old one. Local filtering never
  // interrupts a snapshot refresh, even if the user changes providers.
  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [url]);

  const local = loaded === SNAPSHOT;
  const data = useMemo(() => local ? filterAdminProducts(source.items, filters) : source,
    [source, local, filters]);
  return {
    data, source, setData, loadCurrent, revalidating, activeKey, currentKey: key,
    pending: !local && loaded !== key, failed: !local && errorKey === key,
  };
}
