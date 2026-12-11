import Link from "next/link";
import styles from "@/components/shop/storefront/catalogue-heading.module.css";

/** Compact title bar for the /products catalogue page. */
export function CatalogueHeading({ count }: { count: number }) {
  return (
    <div className={`customerContainer ${styles.heading}`}>
      <nav aria-label="Đường dẫn" className={styles.crumbs}>
        <Link href="/">Trang chủ</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Sản phẩm</span>
      </nav>
      <h1 className={styles.title}>
        Tất cả sản phẩm <span>{count} gói</span>
      </h1>
    </div>
  );
}
