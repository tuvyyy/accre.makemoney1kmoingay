import { VintageFrame } from "@/components/vintage/VintageFrame";
import styles from "@/components/loading/loading.module.css";

export function GlobalLoader({
  message = "Đang mở kho lưu trữ",
}: {
  message?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className={`${styles.loadingTheme} ${styles.globalOverlay}`}
      role="status"
      style={{ backgroundColor: "#17130f" }}
    >
      <VintageFrame className={styles.loaderFrame} />

      <div className={styles.globalStatus}>
        <div aria-hidden="true" className={styles.sealStage}>
          <span className={styles.sealRing} />
          <span className={styles.sealRingInner} />
          <span className={styles.sealShadow} />
          <span className={styles.sealBadge}>ar.</span>
        </div>

        <p className={styles.loadingMessage}>
          {message}
          <span aria-hidden="true" className={styles.loadingDots}>
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </p>
        <p aria-hidden="true" className={styles.loadingNote}>
          ACC RE · DIGITAL ARCHIVE
        </p>
      </div>
    </div>
  );
}
