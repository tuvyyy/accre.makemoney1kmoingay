import styles from "@/components/shop/storefront/catalogue-heading.module.css";

/** Compact title bar for the /products catalogue page: the open category and how many packs it holds. */
export function CatalogueHeading({ count, title }: { count: number; title: string }) {
  return (
    <div className={`customerContainer ${styles.heading}`}>
      <h1 className={styles.title}>
        {title} <span>{count} gói</span>
      </h1>
    </div>
  );
}
