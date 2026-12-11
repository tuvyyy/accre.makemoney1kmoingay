import { ArrowLeft, Check, X } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import styles from "@/components/shop/checkout.module.css";

export const CHECKOUT_STEPS = ["Thông tin", "Xác nhận", "Thanh toán", "Hoàn tất"] as const;
const NUMERALS = ["I", "II", "III", "IV"];

/**
 * The four-step trail shared by checkout and the payment page:
 * I Thông tin → II Xác nhận → III Thanh toán → IV Hoàn tất.
 * `current` is 1-based; steps before it are done. Sits at the top of the right-hand sheet.
 */
export function CheckoutSteps({
  current,
  complete = false,
  failed = false,
}: {
  current: 1 | 2 | 3 | 4;
  /** The current step itself is finished too (order delivered). */
  complete?: boolean;
  /** The current step stopped (order cancelled). */
  failed?: boolean;
}) {
  return (
    <ol aria-label={`Bước ${current}/4: ${CHECKOUT_STEPS[current - 1]}`} className={styles.steps}>
      {CHECKOUT_STEPS.map((label, index) => {
        const step = index + 1;
        const isCurrent = step === current;
        const done = step < current || (isCurrent && complete);
        const state = isCurrent && failed ? "failed" : done ? "done" : isCurrent ? "active" : "pending";
        return (
          <Fragment key={label}>
            {index > 0 ? <li aria-hidden="true" className={styles.stepLine} data-done={step <= current || undefined} /> : null}
            <li aria-current={isCurrent ? "step" : undefined} className={styles.step} data-state={state} title={label}>
              <span className={styles.stepNumber}>
                {state === "done" ? <Check aria-hidden="true" size={14} /> : state === "failed" ? <X aria-hidden="true" size={14} /> : NUMERALS[index]}
              </span>
              <span className={styles.stepLabel}>{label}</span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

/** Row above the sheets with the way back. */
export function CheckoutFlowBar({
  backHref,
  backLabel,
  children,
}: {
  backHref: string;
  backLabel: string;
  children?: ReactNode;
}) {
  return (
    <nav aria-label="Tiến trình mua hàng" className={styles.flowBar}>
      <Link className={styles.flowBack} href={backHref}><ArrowLeft aria-hidden="true" size={16} /> {backLabel}</Link>
      {children}
    </nav>
  );
}
