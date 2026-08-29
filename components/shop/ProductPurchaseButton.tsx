"use client";

import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { trackActivity } from "@/lib/tracking/client";
import type { CheckoutInputMode } from "@/types/products";

export function ProductPurchaseButton({
  checkoutInputMode,
  children,
  className,
  productSlug,
  source,
}: {
  checkoutInputMode?: CheckoutInputMode;
  children: ReactNode;
  className?: string;
  productSlug: string;
  source: string;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  if (checkoutInputMode === "EMAIL") {
    return (
      <Link
        className={className}
        href={`/checkout/${productSlug}`}
        onClick={() => trackActivity("BUY_CLICK", {
          path: window.location.pathname,
          productSlug,
          source,
        })}
      >
        {children}
      </Link>
    );
  }

  async function createQuickOrder() {
    if (submitting) return;
    setSubmitting(true);
    trackActivity("BUY_CLICK", {
      path: window.location.pathname,
      productSlug,
      source,
    });
    trackActivity("CHECKOUT_STARTED", {
      path: window.location.pathname,
      productSlug,
      source: `${source}_quick`,
    });

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...await preauthCsrfHeader() },
        body: JSON.stringify({
          product_slug: productSlug,
          customer_name: "",
          customer_contact: "",
          customer_note: null,
          voucher_code: null,
        }),
      });
      const payload = await response.json().catch(() => null) as {
        data?: { payment_url?: string };
        message?: string;
        ok?: boolean;
      } | null;
      if (!response.ok || !payload?.ok || !payload.data?.payment_url) {
        throw new Error(payload?.message ?? "Không thể tạo mã QR thanh toán.");
      }
      router.push(payload.data.payment_url);
    } catch (error) {
      setSubmitting(false);
      window.alert(error instanceof Error ? error.message : "Không thể tạo mã QR thanh toán.");
    }
  }

  return (
    <button
      aria-busy={submitting}
      className={className}
      disabled={submitting}
      onClick={() => void createQuickOrder()}
      type="button"
    >
      {submitting ? (
        <>
          <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
          Đang tạo QR...
        </>
      ) : children}
    </button>
  );
}
