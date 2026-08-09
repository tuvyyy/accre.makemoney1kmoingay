"use client";

import { useEffect, useState } from "react";
import { GlobalLoader } from "@/components/loading/GlobalLoader";
import styles from "@/components/loading/loading.module.css";

const DISPLAY_DURATION_MS = 480;
const EXIT_DURATION_MS = 160;

export function CustomerInitialLoader() {
  const [phase, setPhase] = useState<"visible" | "leaving" | "hidden">("visible");

  useEffect(() => {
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

    const leaveTimer = window.setTimeout(
      () => setPhase("leaving"),
      DISPLAY_DURATION_MS,
    );
    const hideTimer = window.setTimeout(
      () => {
        releaseScroll();
        setPhase("hidden");
      },
      DISPLAY_DURATION_MS + EXIT_DURATION_MS,
    );

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
      releaseScroll();
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      className={
        phase === "leaving"
          ? `${styles.initialLoaderGate} ${styles.initialLoaderGateLeaving}`
          : styles.initialLoaderGate
      }
    >
      <GlobalLoader message="Đang mở kho lưu trữ" />
    </div>
  );
}
