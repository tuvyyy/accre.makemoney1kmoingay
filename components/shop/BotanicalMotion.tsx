"use client";

import Image from "next/image";
import { useEffect, useId, useRef } from "react";
import styles from "./minimal-customer-auth.module.css";

const LOTUS = "/brand/login-art/lotus-engraving-v1.webp";
const CLOUD = "/brand/login-art/cloud-ornament-v1.webp";
// Follow the transparent gap between the flower and the upper-left leaf.
const BLOOM = "300,0 1120,0 1120,535 500,535 425,410 360,290 300,230";

export function BotanicalMotion({ paused }: { paused: boolean }) {
  const depth = useRef<HTMLDivElement>(null);
  const id = useId().replace(/:/g, "");

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: no-preference) and (pointer: fine)");
    let frame = 0;
    let x = 0;
    let y = 0;
    const reset = () => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      depth.current?.style.setProperty("--art-x", "0px");
      depth.current?.style.setProperty("--art-y", "0px");
    };
    const move = (event: PointerEvent) => {
      if (!media.matches || paused || document.hidden) return;
      x = (event.clientX / window.innerWidth - .5) * 14;
      y = (event.clientY / window.innerHeight - .5) * 8;
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        depth.current?.style.setProperty("--art-x", `${x.toFixed(2)}px`);
        depth.current?.style.setProperty("--art-y", `${y.toFixed(2)}px`);
        frame = 0;
      });
    };
    const leave = (event: PointerEvent) => { if (!event.relatedTarget) reset(); };
    reset();
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerout", leave);
    media.addEventListener("change", reset);
    return () => {
      reset();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerout", leave);
      media.removeEventListener("change", reset);
    };
  }, [paused]);

  return <div className={styles.botanicalScene} aria-hidden="true">
    <div className={styles.artDepth} ref={depth}>
      <div className={styles.lotusArt}>
        {/* Preload one shared raster. SVG partitions let the bloom move at its stem joint. */}
        <Image src={LOTUS} alt="" fill sizes="(max-width: 900px) 220px, 420px" className={styles.lotusSource} unoptimized priority />
        <svg className={styles.lotusDrawing} viewBox="0 0 1120 1404" preserveAspectRatio="xMinYMax meet">
          <defs>
            <clipPath id={`${id}-bloom`}><polygon points={BLOOM} /></clipPath>
            <mask id={`${id}-body`} maskUnits="userSpaceOnUse" x="0" y="0" width="1120" height="1404">
              <rect width="1120" height="1404" fill="white" /><polygon points={BLOOM} fill="black" />
            </mask>
          </defs>
          <g className={styles.lotusPlant}>
            <image href={LOTUS} width="1120" height="1404" mask={`url(#${id}-body)`} />
            <g className={styles.lotusBloom} clipPath={`url(#${id}-bloom)`}>
              <image href={LOTUS} width="1120" height="1404" />
            </g>
          </g>
        </svg>
      </div>
      <div className={styles.cloudHigh}><Image src={CLOUD} alt="" fill sizes="350px" unoptimized /></div>
      <div className={styles.cloudLow}><Image src={CLOUD} alt="" fill sizes="240px" unoptimized /></div>
      <div className={styles.cloudCenter}><Image src={CLOUD} alt="" fill sizes="300px" unoptimized /></div>
    </div>
  </div>;
}
