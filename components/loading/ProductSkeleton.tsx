import styles from "@/components/loading/loading.module.css";

function SkeletonLine({
  className = "",
}: {
  className?: string;
}) {
  return <span aria-hidden="true" className={`${styles.skeletonLine} ${className}`.trim()} />;
}

export function ProductCardSkeleton() {
  return (
    <article aria-hidden="true" className={styles.productSkeletonCard}>
      <div className={`${styles.productSkeletonMedia} ${styles.skeletonBlock}`}>
        <span className={styles.skeletonBadge} />
      </div>
      <div className={styles.productSkeletonBody}>
        <SkeletonLine className={styles.skeletonLineShort} />
        <SkeletonLine className={styles.skeletonLineLong} />
        <SkeletonLine className={styles.skeletonLineMedium} />
        <div className={styles.productSkeletonFacts}>
          <SkeletonLine className={styles.skeletonLineLong} />
          <SkeletonLine className={styles.skeletonLineLong} />
          <SkeletonLine className={styles.skeletonLineMedium} />
          <SkeletonLine className={styles.skeletonLineMedium} />
        </div>
        <div className={styles.productSkeletonFooter}>
          <div>
            <SkeletonLine className={styles.skeletonLineLong} />
            <SkeletonLine className={styles.skeletonLineMedium} />
          </div>
          <span className={styles.skeletonButton} />
        </div>
      </div>
    </article>
  );
}

export function ProductGridSkeleton({
  count = 6,
  label = "Đang tải danh mục sản phẩm",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div
      aria-atomic="true"
      aria-label={label}
      aria-live="polite"
      className={`${styles.loadingTheme} ${styles.skeletonGrid}`}
      role="status"
    >
      {Array.from({ length: count }, (_, index) => (
        <ProductCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function CatalogueSkeleton() {
  return (
    <main
      aria-label="Đang tải cửa hàng"
      aria-live="polite"
      className={`${styles.loadingTheme} ${styles.skeletonSurface}`}
      role="status"
    >
      <div className={styles.skeletonContainer}>
        <div className={styles.skeletonHeader}>
          <span className={styles.skeletonBrand} />
          <span className={styles.skeletonNav} />
        </div>
        <section className={styles.skeletonHero}>
          <div className={styles.skeletonHeroCopy}>
            <SkeletonLine className={styles.skeletonLineShort} />
            <span className={`${styles.skeletonHeading} ${styles.skeletonBlock}`} />
            <SkeletonLine className={styles.skeletonLineLong} />
            <SkeletonLine className={styles.skeletonLineMedium} />
          </div>
          <span className={`${styles.skeletonSummary} ${styles.skeletonBlock}`} />
        </section>
        <div className={styles.skeletonToolbar}>
          <span className={`${styles.skeletonToolbarTitle} ${styles.skeletonBlock}`} />
          <span className={`${styles.skeletonToolbarSearch} ${styles.skeletonBlock}`} />
        </div>
        <ProductGridSkeleton />
      </div>
    </main>
  );
}

export function ProductDetailSkeleton() {
  return (
    <main
      aria-label="Đang tải chi tiết sản phẩm"
      aria-live="polite"
      className={`${styles.loadingTheme} ${styles.skeletonSurface}`}
      role="status"
    >
      <div className={`${styles.skeletonContainer} ${styles.detailSkeleton}`}>
        <section className={styles.detailSkeletonColumn}>
          <SkeletonLine className={styles.skeletonLineShort} />
          <span className={`${styles.skeletonHeading} ${styles.skeletonBlock}`} />
          <SkeletonLine className={styles.skeletonLineLong} />
          <SkeletonLine className={styles.skeletonLineMedium} />
          <span className={`${styles.detailSkeletonArt} ${styles.skeletonBlock}`} />
        </section>
        <aside className={styles.detailSkeletonColumn}>
          <span className={`${styles.detailSkeletonArt} ${styles.skeletonBlock}`} />
          <SkeletonLine className={styles.skeletonLineLong} />
          <SkeletonLine className={styles.skeletonLineMedium} />
          <span className={`${styles.skeletonButton} ${styles.skeletonBlock}`} />
        </aside>
      </div>
    </main>
  );
}

export function OrderListSkeleton() {
  return (
    <main
      aria-label="Đang tải danh sách đơn hàng"
      aria-live="polite"
      className={`${styles.loadingTheme} ${styles.skeletonSurface}`}
      role="status"
    >
      <div className={styles.skeletonContainer}>
        <div className={styles.skeletonHeader}>
          <span className={styles.skeletonBrand} />
          <span className={styles.skeletonNav} />
        </div>
        <div className={styles.skeletonHeroCopy}>
          <SkeletonLine className={styles.skeletonLineShort} />
          <span className={`${styles.skeletonToolbarTitle} ${styles.skeletonBlock}`} />
        </div>
        <div className={styles.orderSkeletonList}>
          {Array.from({ length: 5 }, (_, index) => (
            <div className={styles.orderSkeletonRow} key={index}>
              <SkeletonLine className={styles.skeletonLineLong} />
              <SkeletonLine className={styles.skeletonLineLong} />
              <SkeletonLine className={styles.skeletonLineMedium} />
              <span className={styles.skeletonBadge} />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export function OrderDetailSkeleton() {
  return (
    <main
      aria-label="Đang mở hồ sơ đơn hàng"
      aria-live="polite"
      className={`${styles.loadingTheme} ${styles.skeletonSurface}`}
      role="status"
    >
      <div className={`${styles.skeletonContainer} ${styles.detailSkeleton}`}>
        <section className={styles.detailSkeletonColumn}>
          <SkeletonLine className={styles.skeletonLineShort} />
          <span className={`${styles.skeletonHeading} ${styles.skeletonBlock}`} />
          <SkeletonLine className={styles.skeletonLineMedium} />
          <span className={`${styles.detailSkeletonArt} ${styles.skeletonBlock}`} />
        </section>
        <aside className={styles.detailSkeletonColumn}>
          <SkeletonLine className={styles.skeletonLineShort} />
          <SkeletonLine className={styles.skeletonLineLong} />
          <SkeletonLine className={styles.skeletonLineMedium} />
          <SkeletonLine className={styles.skeletonLineLong} />
          <span className={`${styles.skeletonButton} ${styles.skeletonBlock}`} />
        </aside>
      </div>
    </main>
  );
}
