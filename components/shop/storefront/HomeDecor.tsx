"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "@/components/shop/storefront/home-decor.module.css";

const RIBBON_ITEMS = [
  "Giao nhanh",
  "Tài khoản chính chủ",
  "Bảo hành theo từng gói",
  "Thanh toán VietQR",
  "Hỗ trợ qua Zalo",
  "Đơn ghi nhận tự động",
];

/** Slow gold marquee of shop promises, used as a divider under the hero. */
export function PromiseRibbon() {
  const items = [...RIBBON_ITEMS, ...RIBBON_ITEMS];
  return (
    <div aria-label="Cam kết của shop" className={styles.ribbon} role="region">
      <ul aria-hidden="true" className={styles.track}>
        {items.map((item, index) => (
          <li key={index}>
            {item}
            <span className={styles.star}>✦</span>
          </li>
        ))}
      </ul>
      <p className={styles.srOnly}>{RIBBON_ITEMS.join(", ")}</p>
    </div>
  );
}

/** Marks its content visible while it is on screen, so entrance choreography replays each time a page comes back. */
export function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { root: document.getElementById("customer-content-scroller"), rootMargin: "0px 0px -18% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={`${styles.reveal} ${className}`} data-visible={visible ? "true" : undefined} ref={ref}>
      {children}
    </div>
  );
}

/** Chapter-style section title: "Nº 02" numeral, kicker, serif title and an engraved cloud flourish. */
export function ChapterHeading({
  action,
  id,
  kicker,
  number,
  title,
}: {
  action?: ReactNode;
  id: string;
  kicker: string;
  number: string;
  title: string;
}) {
  return (
    <div className={styles.chapter}>
      <span aria-hidden="true" className={styles.numeral}>Nº {number}</span>
      <div className={styles.chapterText}>
        <p className={styles.kicker}>{kicker}</p>
        <h2 id={id}>{title}</h2>
        <span aria-hidden="true" className={styles.flourish} />
      </div>
      {action ? <div className={styles.chapterAction}>{action}</div> : null}
    </div>
  );
}

export type StoryPageVariant = "spotlight" | "lotus" | "route" | "postal";

const LOTUS_ART = "/brand/login-art/lotus-engraving-v1.webp";
const CLOUD_ART = "/brand/login-art/cloud-ornament-v1.webp";

/** One full-screen "page" of the home story, with its own background artwork and a big outlined numeral. */
export function StoryPage({
  children,
  id,
  labelledBy,
  number,
  variant,
}: {
  children: ReactNode;
  id: string;
  labelledBy: string;
  number: string;
  variant: StoryPageVariant;
}) {
  return (
    <section aria-labelledby={labelledBy} className={`${styles.page} ${styles[variant]}`} data-story-page id={id}>
      <div aria-hidden="true" className={styles.pageArt}>
        <span className={styles.watermark}>{number}</span>
        {variant === "lotus" ? (
          <span className={styles.artLotus} style={{ backgroundImage: `url(${LOTUS_ART})` }} />
        ) : null}
        {variant === "spotlight" || variant === "route" ? (
          <>
            <span className={`${styles.artCloud} ${styles.artCloudA}`} style={{ backgroundImage: `url(${CLOUD_ART})` }} />
            <span className={`${styles.artCloud} ${styles.artCloudB}`} style={{ backgroundImage: `url(${CLOUD_ART})` }} />
          </>
        ) : null}
        {variant === "postal" ? <span className={styles.artPostal} /> : null}
      </div>
      <div className={styles.stage}>
        <Reveal className={`customerContainer ${styles.pageInner}`}>{children}</Reveal>
      </div>
    </section>
  );
}

/** Right-edge page indicator: one dot per story page, highlights the one in view and jumps on click. */
export function StoryDots({ pages }: { pages: { id: string; label: string }[] }) {
  const [active, setActive] = useState(pages[0]?.id);

  useEffect(() => {
    const scroller = document.getElementById("customer-content-scroller");
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActive(visible.target.id);
      },
      { root: scroller, threshold: [0.35, 0.6] },
    );
    pages.forEach(({ id }) => {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [pages]);

  return (
    <nav aria-label="Các phần của trang chủ" className={styles.dots}>
      {pages.map((page, index) => (
        <button
          aria-current={active === page.id ? "true" : undefined}
          aria-label={page.label}
          key={page.id}
          onClick={() => document.getElementById(page.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
          type="button"
        >
          <span className={styles.dotLabel}>{String(index + 1).padStart(2, "0")} · {page.label}</span>
          <span className={styles.dot} />
        </button>
      ))}
    </nav>
  );
}

/**
 * Turns the shared page scroller into a page-by-page story while the home page is mounted:
 * exposes the visible height as --page-h, enables scroll snapping and writes each page's
 * scroll progress as --enter (1 = just below the fold, 0 = in place) and --exit
 * (0 = in place, 1 = scrolled away) so CSS can drive the transitions between pages.
 */
export function useStoryScroller() {
  useEffect(() => {
    const scroller = document.getElementById("customer-content-scroller");
    if (!scroller) return;
    const motion = window.matchMedia("(min-width: 768px) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const previousSnap = scroller.style.scrollSnapType;
    const update = () => scroller.style.setProperty("--page-h", `${scroller.clientHeight}px`);
    update();
    scroller.style.scrollSnapType = "y proximity";
    const observer = new ResizeObserver(update);
    observer.observe(scroller);

    let frame = 0;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    const measure = () => {
      frame = 0;
      const header = parseFloat(getComputedStyle(scroller).getPropertyValue("--customer-header-height")) || 72;
      const box = scroller.getBoundingClientRect();
      const viewTop = box.top + header;
      const viewHeight = Math.max(1, box.height - header);
      const pages = Array.from(scroller.querySelectorAll<HTMLElement>("#home, [data-story-page]"), (page) => {
        const rect = page.getBoundingClientRect();
        return { page, top: rect.top, bottom: rect.bottom };
      });
      pages.forEach(({ page, top, bottom }, index) => {
        const enter = clamp((top - viewTop) / viewHeight).toFixed(3);
        // The last page is followed by the footer, not another page, so it never sinks away.
        const isLast = index === pages.length - 1;
        const exit = isLast ? "0.000" : clamp((viewTop + viewHeight - bottom) / viewHeight).toFixed(3);
        if (page.style.getPropertyValue("--enter") !== enter) page.style.setProperty("--enter", enter);
        if (page.style.getPropertyValue("--exit") !== exit) page.style.setProperty("--exit", exit);
      });
    };
    const schedule = () => {
      if (motion.matches && !frame) frame = window.requestAnimationFrame(measure);
    };
    schedule();
    scroller.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    motion.addEventListener("change", schedule);

    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      motion.removeEventListener("change", schedule);
      if (frame) window.cancelAnimationFrame(frame);
      scroller.style.scrollSnapType = previousSnap;
      scroller.style.removeProperty("--page-h");
    };
  }, []);
}
