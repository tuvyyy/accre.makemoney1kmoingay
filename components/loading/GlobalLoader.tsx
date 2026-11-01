import Image from "next/image";
import { useId, type CSSProperties } from "react";
import styles from "@/components/loading/loading.module.css";

// Static, seeded polygons give dry, torn ink edges without per-frame noise filters.
function inkContour(seed: number) {
  let state = (Math.round(seed * 10000) ^ 0x9e3779b9) >>> 0;
  const random = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const coordinates = (x: number, y: number) => [x, y].map(value => Math.round(value * 100) / 100).join(",");
  function blot(cx: number, cy: number, radius: number, steps: number, stretch = 1) {
    return Array.from({ length: steps }, (_, index) => {
      const angle = index / steps * Math.PI * 2;
      const r = radius * (1 + .11 * Math.sin(angle * 3 + seed) + .07 * Math.cos(angle * 7 - seed)
        + .035 * Math.sin(angle * 13 + seed * .6) + .018 * Math.cos(angle * 23 + seed)
        + .035 * (random() * 2 - 1));
      return (index ? "L" : "M") + coordinates(cx + Math.cos(angle) * r * stretch, cy + Math.sin(angle) * r);
    }).join("") + "Z";
  }
  let path = blot(0, 0, 400, 208, 1.15);
  // Small detached marks grow with each parent pool and are absorbed as fronts join.
  for (let index = 0; index < 14; index++) {
    const angle = (index + random() * .6) / 14 * Math.PI * 2;
    const distance = 440 + random() * 150;
    path += blot(Math.cos(angle) * distance * 1.12, Math.sin(angle) * distance,
      7 + random() * 18, 12);
  }
  return path;
}

const INK_ORIGINS = [
  { x: 220, y: 230, angle: -26, sx: 1.05, sy: .85, delay: 0, duration: 1300, seed: .8 },
  { x: 1300, y: 200, angle: 64, sx: .74, sy: 1.1, delay: 90, duration: 1280, seed: 2.2 },
  { x: 780, y: 440, angle: 12, sx: .9, sy: .8, delay: 460, duration: 980, seed: 3.9 },
  { x: 980, y: 820, angle: -12, sx: 1.14, sy: .8, delay: 160, duration: 1280, seed: 5.3 },
  { x: 420, y: 740, angle: 32, sx: .86, sy: .78, delay: 260, duration: 1150, seed: 7.8 },
].map(origin => ({ ...origin, path: inkContour(origin.seed) }));
const CORNERS = ["tl", "tr", "bl", "br"] as const;
const INK_TIME_SCALE = 1.504;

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
            style={{ "--ink-delay": `${origin.delay * INK_TIME_SCALE}ms`, "--ink-duration": `${origin.duration * INK_TIME_SCALE}ms` } as CSSProperties}
            className={styles.inkAperture + " " + (layer === "edge" ? styles.inkEdge : styles.inkFace)} />
        </g>)}
      </mask>)}
    </defs>
    {/* Five staggered openings with a shared thin edge, not full-screen repeated waves. */}
    <rect width="1600" height="1000" fill="#b39360" fillOpacity=".32" mask={"url(#" + id + "-edge)"} />
    <rect width="1600" height="1000" fill={"url(#" + id + "-surface)"} mask={"url(#" + id + "-ink)"} />
  </svg>;
}

export function GlobalLoader({ leaving = false, message = "Đang mở kho lưu trữ" }: { leaving?: boolean; message?: string }) {
  const id = useId().replace(/:/g, "");
  return <div role="status" aria-label={message} aria-live="polite" aria-busy="true" data-archive-loader="" data-phase={leaving ? "leaving" : "loading"}
    className={styles.loadingTheme + " " + styles.globalOverlay + (leaving ? " " + styles.globalOverlayLeaving : "")}>
    <InkCurtain id={id} />
    <div className={styles.archiveEmblem}>
      {CORNERS.map((corner, index) => <div key={corner} aria-hidden="true" data-loader-corner={corner}
        className={styles.emblemCorner + " " + styles["emblemCorner" + corner.toUpperCase()]} style={{ "--corner-order": index } as CSSProperties}>
        <Image alt="" src={"/vintage-frame/corner-" + corner + ".png"} width={158} height={162} unoptimized priority />
        <span className={styles.cornerGilding} style={{ maskImage: "url(/vintage-frame/corner-" + corner + ".png)", WebkitMaskImage: "url(/vintage-frame/corner-" + corner + ".png)" }} />
      </div>)}
      <div className={styles.emblemCopy}>
        <span aria-hidden="true" className={styles.archiveWordmark}>
          {Array.from("acc re.").map((letter, index) => <span key={index} className={styles.archiveLetter}
            style={{ "--letter-order": index } as CSSProperties}>{letter === " " ? "\u00a0" : letter}</span>)}
        </span>
      </div>
    </div>
  </div>;
}
