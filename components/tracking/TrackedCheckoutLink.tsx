"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { trackActivity } from "@/lib/tracking/client";

export function TrackedCheckoutLink({
  productSlug,
  source,
  ...props
}: ComponentProps<typeof Link> & { productSlug: string; source: string }) {
  return (
    <Link
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        if (!event.defaultPrevented) {
          trackActivity("BUY_CLICK", {
            path: window.location.pathname,
            productSlug,
            source,
          });
        }
      }}
    />
  );
}
