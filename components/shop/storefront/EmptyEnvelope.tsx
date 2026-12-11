import type { ReactNode } from "react";
import styles from "@/components/shop/storefront/empty-envelope.module.css";

/** Empty-state illustration: an opened envelope with nothing inside, a title, a note and an optional action. */
export function EmptyEnvelope({
  action,
  note,
  title,
}: {
  action?: ReactNode;
  note?: ReactNode;
  title: string;
}) {
  return (
    <div className={styles.empty} role="status">
      <div aria-hidden="true" className={styles.scene}>
        <span className={styles.shadow} />
        <span className={styles.envelope}>
          <span className={styles.back} />
          <span className={styles.flap} />
          <span className={styles.pocket} />
          <span className={styles.dust} />
        </span>
      </div>
      <h3 className={styles.title}>{title}</h3>
      {note ? <p className={styles.note}>{note}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
