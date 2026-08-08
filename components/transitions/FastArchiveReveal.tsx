"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type AnimationEvent,
} from "react";
import styles from "@/components/transitions/fast-archive-reveal.module.css";

const INTRO_COOKIE = "acc_re_intro_seen";
const FALLBACK_DURATION_MS = 1200;

export function FastArchiveReveal({
  onComplete,
}: {
  onComplete?: () => void;
}) {
  const [visible, setVisible] = useState(true);
  const completedRef = useRef(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const restoreScrollRef = useRef<() => void>(() => undefined);

  const complete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;

    document.cookie = `${INTRO_COOKIE}=1; Path=/; SameSite=Lax`;
    restoreScrollRef.current();
    onComplete?.();
    setVisible(false);
  }, [onComplete]);

  useEffect(() => {
    const customerScroller = document.querySelector<HTMLElement>(
      '[data-scroll-owner="customer"]',
    );
    const root = document.documentElement;
    const body = document.body;
    const previousScrollerOverflow = customerScroller?.style.overflow ?? "";
    const previousRootOverflow = root.style.overflow;
    const previousBodyOverflow = body.style.overflow;

    if (customerScroller) {
      customerScroller.style.overflow = "hidden";
    } else {
      root.style.overflow = "hidden";
      body.style.overflow = "hidden";
    }

    overlayRef.current?.classList.add(styles.running);

    let restored = false;
    restoreScrollRef.current = () => {
      if (restored) return;
      restored = true;

      if (customerScroller) {
        customerScroller.style.overflow = previousScrollerOverflow;
      } else {
        root.style.overflow = previousRootOverflow;
        body.style.overflow = previousBodyOverflow;
      }
    };

    const fallback = window.setTimeout(complete, FALLBACK_DURATION_MS);

    return () => {
      window.clearTimeout(fallback);
      restoreScrollRef.current();
    };
  }, [complete]);

  const handleAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.currentTarget !== event.target) return;

    if (
      event.animationName.includes("panelRightOpen") ||
      event.animationName.includes("panelReducedOut")
    ) {
      complete();
    }
  };

  if (!visible) return null;

  return (
    <div aria-hidden="true" className={styles.overlay} ref={overlayRef}>
      <div className={styles.leftPanel} />
      <div
        className={styles.rightPanel}
        onAnimationEnd={handleAnimationEnd}
      />
      <div className={styles.seal}>
        <div className={styles.sealInner}>
          <span>AR</span>
        </div>
      </div>
    </div>
  );
}
