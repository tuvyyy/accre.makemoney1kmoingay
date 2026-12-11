import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import styles from "@/components/shop/checkout.module.css";

/** "P.S. Cần giúp đỡ?" line under the checkout and payment sheets. */
export function CheckoutHelpLine({ zaloHref }: { zaloHref: string }) {
  return (
    <p className={styles.postscript}>
      <b>P.S.</b>
      Cần giúp đỡ?
      <span className={styles.postscriptLinks}>
        <a className={styles.postscriptLink} href={zaloHref} rel="noopener noreferrer" target="_blank">Nhắn Zalo Admin <ArrowUpRight aria-hidden="true" size={13} /></a>
        <Link className={styles.postscriptLink} href="/#lookup">Tra cứu đơn hàng</Link>
      </span>
    </p>
  );
}
