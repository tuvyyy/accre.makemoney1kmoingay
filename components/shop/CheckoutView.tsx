"use client";

import { useState } from "react";
import { CheckoutForm, type CheckoutCustomer, type CheckoutFormStep } from "@/components/shop/CheckoutForm";
import { CheckoutFlowBar } from "@/components/shop/CheckoutSteps";
import { OrderSummary } from "@/components/shop/OrderSummary";
import styles from "@/components/shop/checkout.module.css";
import type { Product } from "@/types";

/** Steps I–II: the flow bar above, the order sheet and recipient form side by side. */
export function CheckoutView({
  product,
  customer,
  disabledReason,
}: {
  product: Product;
  customer: CheckoutCustomer | null;
  disabledReason?: string;
}) {
  const [step, setStep] = useState<CheckoutFormStep>("DETAILS");

  return (
    <>
      <CheckoutFlowBar backHref={`/product/${product.slug}`} backLabel="Quay lại sản phẩm" />
      <section className={styles.layout}>
        <OrderSummary product={product} />
        <CheckoutForm
          customer={customer}
          disabledReason={disabledReason}
          onStepChange={setStep}
          product={product}
          step={step}
        />
      </section>
    </>
  );
}
