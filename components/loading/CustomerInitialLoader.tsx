"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { GlobalLoader } from "@/components/loading/GlobalLoader";
import styles from "@/components/loading/loading.module.css";

const DISPLAY_DURATION_MS = 850;
// The last ink pool completes at about 2166ms; retain a small cleanup margin.
const EXIT_DURATION_MS = 2350;

export function CustomerInitialLoader() {
  const pathname = usePathname();
  const hasAuthEntrance = pathname === "/login" || pathname === "/register";
  const [phase, setPhase] = useState<"visible" | "leaving" | "hidden">("hidden");
  const [preview, setPreview] = useState(false);
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    if (hasAuthEntrance) return;
    if (!new URLSearchParams(window.location.search).has("preview_loader")) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    queueMicrotask(() => {
      setPreview(true);
      setPhase("visible");
    });

    const preventScroll = (event: Event) => event.preventDefault();
    let listenersActive = true;

    document.addEventListener("wheel", preventScroll, { passive: false });
    document.addEventListener("touchmove", preventScroll, { passive: false });

    const releaseScroll = () => {
      if (!listenersActive) return;
      listenersActive = false;
      document.removeEventListener("wheel", preventScroll);
      document.removeEventListener("touchmove", preventScroll);
    };

    const held = cycle === 0;
    const displayDuration = reducedMotion ? 100 : DISPLAY_DURATION_MS;
    const exitDuration = reducedMotion ? 100 : EXIT_DURATION_MS;
    const leaveTimer = held ? undefined : window.setTimeout(
      () => setPhase("leaving"),
      displayDuration,
    );
    const hideTimer = held ? undefined : window.setTimeout(
      () => {
        releaseScroll();
        setPhase("hidden");
      },
      displayDuration + exitDuration,
    );

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
      releaseScroll();
    };
  }, [hasAuthEntrance, cycle]);

  if (hasAuthEntrance) return null;

  return (
    <>
    {phase !== "hidden" && <div
      className={
        phase === "leaving"
          ? `${styles.initialLoaderGate} ${styles.initialLoaderGateLeaving}`
          : styles.initialLoaderGate
      }
    >
      <GlobalLoader leaving={phase === "leaving"} message="Đang mở kho lưu trữ" />
    </div>}
    {preview && <button type="button" className={styles.previewControls} disabled={cycle > 0 && phase !== "hidden"}
      onClick={() => { setPhase("visible"); setCycle(value => value + 1); }}>
      {cycle === 0 ? "Chạy thử hiệu ứng mở trang" : phase === "hidden" ? "Xem lại loading" : "Đang chạy hiệu ứng…"}
    </button>}
    </>
  );
}
