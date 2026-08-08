import styles from "@/components/loading/loading.module.css";

export function InlineLoader({
  className = "",
  label = "Đang xử lý",
  size = 17,
}: {
  className?: string;
  label?: string;
  size?: number;
}) {
  return (
    <span
      aria-label={label}
      className={`${styles.inlineLoader} ${className}`.trim()}
      role="status"
      style={{ "--inline-loader-size": `${size}px` } as React.CSSProperties}
    />
  );
}
