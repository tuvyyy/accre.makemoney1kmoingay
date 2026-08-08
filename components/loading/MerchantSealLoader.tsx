import styles from "@/components/loading/loading.module.css";

export function MerchantSealLoader({
  label = "Đang xử lý",
  size = 96,
}: {
  label?: string;
  size?: number;
}) {
  return (
    <div
      aria-label={label}
      className={`${styles.loadingTheme} ${styles.compactSealStage}`}
      role="status"
      style={{ width: size }}
    >
      <span aria-hidden="true" className={styles.sealRing} />
      <span aria-hidden="true" className={styles.sealRingInner} />
      <span
        aria-hidden="true"
        className={`${styles.sealShadow} ${styles.compactSealShadow}`}
      />
      <span
        aria-hidden="true"
        className={`${styles.sealBadge} ${styles.compactSealBadge}`}
      >
        ar.
      </span>
    </div>
  );
}
