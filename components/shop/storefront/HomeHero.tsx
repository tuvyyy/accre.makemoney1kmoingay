"use client";

import { ArrowDown, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import styles from "@/components/shop/storefront/home-hero.module.css";

const LOTUS = "/brand/login-art/lotus-engraving-v1.webp";
const CLOUD = "/brand/login-art/cloud-ornament-v1.webp";

// Each word carries its overall index so the reveal can stagger across both lines.
const TITLE_LINES = [
  { words: ["Chào", "bạn", "ghé", "tiệm,"], accent: false },
  { words: ["mở", "thư,", "nhận", "tài", "khoản."], accent: true },
].map((line, lineIndex, lines) => {
  const offset = lines.slice(0, lineIndex).reduce((sum, previous) => sum + previous.words.length, 0);
  return { ...line, words: line.words.map((text, index) => ({ text, order: offset + index })) };
});

// Deterministic petal layout (no Math.random, so server and client markup match).
const PETALS = Array.from({ length: 16 }, (_, index) => ({
  left: (index * 37 + 11) % 100,
  delay: -((index * 1.7) % 14),
  duration: 11 + ((index * 5) % 9),
  size: 6 + ((index * 3) % 7),
  drift: ((index % 2 === 0 ? 1 : -1) * (24 + ((index * 13) % 50))),
  gold: index % 3 !== 0,
}));

/** 1.793 -> "1.700+", 342 -> "342". */
function formatSoldTotal(total: number) {
  if (total < 1000) return new Intl.NumberFormat("vi-VN").format(total);
  return `${new Intl.NumberFormat("vi-VN").format(Math.floor(total / 100) * 100)}+`;
}

/** Full-height opening scene: engraved lotus growing in, drifting clouds and petals, word-by-word greeting. */
export function HomeHero({ nextId, soldTotal }: { nextId: string; soldTotal: number }) {
  const sceneRef = useRef<HTMLElement>(null);

  // Gentle parallax on the artwork, following the pointer.
  useEffect(() => {
    const scene = sceneRef.current;
    const media = window.matchMedia("(prefers-reduced-motion: no-preference) and (pointer: fine)");
    if (!scene) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      scene.style.setProperty("--px", x.toFixed(3));
      scene.style.setProperty("--py", y.toFixed(3));
      frame = 0;
    };
    const move = (event: PointerEvent) => {
      if (!media.matches) return;
      x = event.clientX / window.innerWidth - 0.5;
      y = event.clientY / window.innerHeight - 0.5;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const scrollToNext = () => {
    document.getElementById(nextId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section aria-labelledby="home-hero-title" className={styles.hero} id="home" ref={sceneRef}>
      <div aria-hidden="true" className={styles.glow} />

      {/* ---- Artwork ---- */}
      <div aria-hidden="true" className={styles.art}>
        <div className={`${styles.cloud} ${styles.cloudLeft}`} style={{ backgroundImage: `url(${CLOUD})` }} />
        <div className={`${styles.cloud} ${styles.cloudRight}`} style={{ backgroundImage: `url(${CLOUD})` }} />
        <div className={`${styles.lotus} ${styles.lotusLeft}`}>
          <div className={styles.lotusSway} style={{ backgroundImage: `url(${LOTUS})` }} />
        </div>
        <div className={`${styles.lotus} ${styles.lotusRight}`}>
          <div className={styles.lotusSway} style={{ backgroundImage: `url(${LOTUS})` }} />
        </div>
        <div className={styles.petals}>
          {PETALS.map((petal, index) => (
            <span
              className={petal.gold ? styles.petal : `${styles.petal} ${styles.petalRose}`}
              key={index}
              style={
                {
                  "--left": `${petal.left}%`,
                  "--delay": `${petal.delay}s`,
                  "--duration": `${petal.duration}s`,
                  "--size": `${petal.size}px`,
                  "--drift": `${petal.drift}px`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      </div>

      {/* ---- Corners ---- */}
      <p className={`${styles.corner} ${styles.topLeft}`}>
        <span className={styles.rule} /> Thư ngỏ · Nº 01
      </p>
      {soldTotal > 0 ? (
        <p className={`${styles.corner} ${styles.topRight}`}>
          <strong>{formatSoldTotal(soldTotal)}</strong> lượt bán
        </p>
      ) : null}
      <nav aria-label="Lối tắt" className={`${styles.corner} ${styles.bottomLeft}`}>
        <Link href="/products">Sản phẩm</Link>
        <span aria-hidden="true">·</span>
        <a href="#how-to-buy">Cách mua</a>
        <span aria-hidden="true">·</span>
        <a href="#support">Hỗ trợ</a>
      </nav>
      <button className={`${styles.corner} ${styles.bottomRight}`} onClick={scrollToNext} type="button">
        Bắt đầu xem
        <span className={styles.scrollCue}><ArrowDown aria-hidden="true" size={14} /></span>
      </button>

      {/* ---- Greeting ---- */}
      <div className={styles.content}>
        <p className={styles.kicker}>acc re · cửa hàng tài khoản số</p>
        <h1 className={styles.title} id="home-hero-title">
          {TITLE_LINES.map((line, lineIndex) => (
            <span className={line.accent ? `${styles.line} ${styles.accent}` : styles.line} key={lineIndex}>
              {line.words.map((word) => (
                <span className={styles.word} key={word.order} style={{ "--w": word.order } as CSSProperties}>
                  {word.text}
                </span>
              ))}
            </span>
          ))}
        </h1>
        <p className={styles.lede}>
          Tài khoản số chính chủ. Chọn gói, quét mã QR, tài khoản được giao thẳng vào đơn hàng của bạn.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/products">
            Xem sản phẩm <ArrowRight aria-hidden="true" size={16} />
          </Link>
          <a className={styles.ghost} href="#lookup">Tra đơn hàng</a>
        </div>
      </div>
    </section>
  );
}
