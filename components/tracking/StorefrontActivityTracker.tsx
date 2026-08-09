"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { trackActivity } from "@/lib/tracking/client";

export function StorefrontActivityTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname === "/admin" || pathname.startsWith("/admin/")) return;
    trackActivity("PAGE_VIEW", { path: pathname, source: "storefront" });

    const product = pathname.match(/^\/product\/([^/]+)$/);
    if (product) {
      trackActivity("PRODUCT_VIEW", {
        path: pathname,
        productSlug: decodeURIComponent(product[1]),
        source: "product_page",
      });
    }

    const checkout = pathname.match(/^\/checkout\/([^/]+)$/);
    if (checkout) {
      trackActivity("CHECKOUT_VIEW", {
        path: pathname,
        productSlug: decodeURIComponent(checkout[1]),
        source: "checkout",
      });
    }
    if (/^\/order\/[^/]+\/payment$/.test(pathname)) {
      trackActivity("PAYMENT_VIEW", { path: pathname, source: "payment" });
    }
  }, [pathname]);

  return null;
}
