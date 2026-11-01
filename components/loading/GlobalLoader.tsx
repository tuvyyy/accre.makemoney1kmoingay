import Image from "next/image";
import { useId, type CSSProperties } from "react";
import styles from "@/components/loading/loading.module.css";

// Related contours with independent silhouettes, rather than copies of one blot.
function inkContour(seed: number) {
  // Quantize coordinates so Node and browser trig rounding hydrate identically.
  const coordinates = (values: readonly number[]) => values.map(value => Math.round(value * 1000) / 1000).join(",");
  const points = Array.from({ length: 64 }, (_, index) => {
    const angle = index / 64 * Math.PI * 2;
    const radius = 400 * (1 + .11 * Math.sin(angle * 3 + seed) + .065 * Math.cos(angle * 5 - seed * .7)
      + .025 * Math.sin(angle * 11 + seed * 1.3) + .012 * Math.cos(angle * 17 - seed));
    return [Math.cos(angle) * radius * 1.15, Math.sin(angle) * radius] as const;
  });
  return points.map((point, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const after = points[(index + 2) % points.length];
    const c1 = [point[0] + (next[0] - previous[0]) / 6, point[1] + (next[1] - previous[1]) / 6];
    const c2 = [next[0] - (after[0] - point[0]) / 6, next[1] - (after[1] - point[1]) / 6];
    return (index === 0 ? "M" + coordinates(point) : "") + " C" + coordinates(c1) + " " + coordinates(c2) + " " + coordinates(next);
  }).join("") + "Z";
}

const INK_ORIGINS = [
  { x: 220, y: 230, angle: -26, sx: 1.05, sy: .85, delay: 40, duration: 1260, seed: .8 },
  { x: 1300, y: 200, angle: 64, sx: .74, sy: 1.1, delay: 220, duration: 1150, seed: 2.2 },
  { x: 780, y: 440, angle: 12, sx: .9, sy: .8, delay: 150, duration: 1200, seed: 3.9 },
  { x: 980, y: 820, angle: -12, sx: 1.14, sy: .8, delay: 360, duration: 1080, seed: 5.3 },
  { x: 420, y: 740, angle: 32, sx: .86, sy: .78, delay: 550, duration: 900, seed: 7.8 },
].map(origin => ({ ...origin, path: inkContour(origin.seed) }));
const CORNERS = ["tl", "tr", "bl", "br"] as const;

function InkCurtain({ id }: { id: string }) {
  return <svg aria-hidden="true" focusable="false" className={styles.inkBleedCurtain} viewBox="0 0 1600 1000" preserveAspectRatio="none">
    <defs>
      <radialGradient id={id + "-surface"} cx="48%" cy="44%" r="70%">
        <stop offset="0" stopColor="#2b2119" /><stop offset=".55" stopColor="#19130f" /><stop offset="1" stopColor="#100d0a" />
      </radialGradient>
      {(["edge", "ink"] as const).map(layer => <mask key={layer} id={id + "-" + layer} maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="1000" style={{ maskType: "luminance" }}>
        <rect width="1600" height="1000" fill="white" />
        {INK_ORIGINS.map((origin, index) => <g key={index} transform={`translate(${origin.x} ${origin.y}) rotate(${origin.angle}) scale(${origin.sx} ${origin.sy})`}>
          <path d={origin.path} fill="black" data-ink-origin={layer === "ink" ? index : undefined}
            style={{ "--ink-delay": `${origin.delay}ms`, "--ink-duration": `${origin.duration}ms` } as CSSProperties}
            className={styles.inkAperture + " " + (layer === "edge" ? styles.inkEdge : styles.inkFace)} />
        </g>)}
      </mask>)}
    </defs>
    {/* Five staggered openings with a shared thin edge, not full-screen repeated waves. */}
    <rect width="1600" height="1000" fill="#b39360" fillOpacity=".48" mask={"url(#" + id + "-edge)"} />
    <rect width="1600" height="1000" fill={"url(#" + id + "-surface)"} mask={"url(#" + id + "-ink)"} />
  </svg>;
}

export function GlobalLoader({ leaving = false, message = "Đang mở kho lưu trữ" }: { leaving?: boolean; message?: string }) {
  const id = useId().replace(/:/g, "");
  return <div role="status" aria-live="polite" aria-busy="true" data-archive-loader="" data-phase={leaving ? "leaving" : "loading"}
    className={styles.loadingTheme + " " + styles.globalOverlay + (leaving ? " " + styles.globalOverlayLeaving : "")}>
    <InkCurtain id={id} />
    <div aria-hidden="true" className={styles.engravingBackdrop} />
    <div className={styles.archiveEmblem}>
      <svg aria-hidden="true" className={styles.emblemRules} viewBox="0 0 520 350" fill="none" preserveAspectRatio="none">
        <path className={styles.engravedLine} d="M81 70 C148 70 141 35 211 43 Q260 14 309 43 C379 35 372 70 439 70 M81 280 C148 280 141 315 211 307 Q260 336 309 307 C379 315 372 280 439 280" />
        <path className={styles.engravedAccent} d="M131 65 C174 45 208 59 240 40 M280 40 C312 59 346 45 389 65 M131 285 C174 305 208 291 240 310 M280 310 C312 291 346 305 389 285" />
        <path className={styles.engravedDiamond} d="M260 24l5 7-5 7-5-7z M260 312l5 7-5 7-5-7z" />
      </svg>
      {CORNERS.map((corner, index) => <div key={corner} aria-hidden="true" data-loader-corner={corner}
        className={styles.emblemCorner + " " + styles["emblemCorner" + corner.toUpperCase()]} style={{ "--corner-order": index } as CSSProperties}>
        <Image alt="" src={"/vintage-frame/corner-" + corner + ".png"} width={158} height={162} unoptimized priority />
        <span className={styles.cornerGilding} style={{ maskImage: "url(/vintage-frame/corner-" + corner + ".png)", WebkitMaskImage: "url(/vintage-frame/corner-" + corner + ".png)" }} />
      </div>)}
      <div className={styles.emblemCopy}>
        <span aria-hidden="true" className={styles.archiveEyebrow}><i />THE DIGITAL COLLECTION<i /></span>
        <span aria-hidden="true" className={styles.archiveWordmark}>acc re<span>.</span></span>
        <span aria-hidden="true" className={styles.archiveSubtitle}>Digital merchant archive</span>
        <Image className={styles.centerOrnament} alt="" aria-hidden="true" src="/vintage-frame/ornament-bottom.png" width={214} height={50} priority unoptimized />
      </div>
      <div className={styles.archiveLoadingMeta}>
        <p className={styles.archiveMessage}>{message}<span className={styles.archiveEllipsis} aria-hidden="true">…</span></p>
        <div className={styles.archiveProgress} aria-hidden="true"><span /></div>
      </div>
    </div>
  </div>;
}
