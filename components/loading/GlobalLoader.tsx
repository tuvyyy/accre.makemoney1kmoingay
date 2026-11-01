import Image from "next/image";
import { useId, type CSSProperties } from "react";
import styles from "@/components/loading/loading.module.css";

// One connected contour with broad ink fronts, without repeated splatters.
function inkContour() {
  // Quantize coordinates so Node and browser trig rounding hydrate identically.
  const coordinates = (values: readonly number[]) => values.map(value => Math.round(value * 1000) / 1000).join(",");
  const points = Array.from({ length: 64 }, (_, index) => {
    const angle = index / 64 * Math.PI * 2;
    const radius = 400 * (1 + .11 * Math.sin(angle * 3 + .8) + .065 * Math.cos(angle * 5 - .5)
      + .025 * Math.sin(angle * 11) + .012 * Math.cos(angle * 17));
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

const INK_CONTOUR = inkContour();
const CORNERS = ["tl", "tr", "bl", "br"] as const;

function InkCurtain({ id }: { id: string }) {
  return <svg aria-hidden="true" focusable="false" className={styles.inkBleedCurtain} viewBox="0 0 1600 1000" preserveAspectRatio="none">
    <defs>
      <radialGradient id={id + "-surface"} cx="48%" cy="44%" r="70%">
        <stop offset="0" stopColor="#2b2119" /><stop offset=".55" stopColor="#19130f" /><stop offset="1" stopColor="#100d0a" />
      </radialGradient>
      {(["edge", "ink"] as const).map(layer => <mask key={layer} id={id + "-" + layer} maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="1000" style={{ maskType: "luminance" }}>
        <rect width="1600" height="1000" fill="white" />
        <g transform="translate(810 500)"><path d={INK_CONTOUR} fill="black" className={styles.inkAperture + " " + (layer === "edge" ? styles.inkEdge : styles.inkFace)} /></g>
      </mask>)}
    </defs>
    {/* One clock and contour; the lower surface is only a narrow wet rim. */}
    <rect width="1600" height="1000" fill="#b39360" fillOpacity=".48" mask={"url(#" + id + "-edge)"} />
    <rect width="1600" height="1000" fill={"url(#" + id + "-surface)"} mask={"url(#" + id + "-ink)"} />
  </svg>;
}

export function GlobalLoader({ leaving = false, message = "Đang mở kho lưu trữ" }: { leaving?: boolean; message?: string }) {
  const id = useId().replace(/:/g, "");
  return <div role="status" aria-live="polite" aria-busy="true" data-archive-loader="" data-phase={leaving ? "leaving" : "loading"}
    className={styles.loadingTheme + " " + styles.globalOverlay + (leaving ? " " + styles.globalOverlayLeaving : "")}>
    <InkCurtain id={id} />
    <div className={styles.archiveEmblem}>
      <div aria-hidden="true" className={styles.emblemRules} />
      {CORNERS.map((corner, index) => <div key={corner} aria-hidden="true" data-loader-corner={corner}
        className={styles.emblemCorner + " " + styles["emblemCorner" + corner.toUpperCase()]} style={{ "--corner-order": index } as CSSProperties}>
        <Image alt="" src={"/vintage-frame/corner-" + corner + ".png"} width={158} height={162} unoptimized priority />
        <span className={styles.cornerGilding} style={{ maskImage: "url(/vintage-frame/corner-" + corner + ".png)", WebkitMaskImage: "url(/vintage-frame/corner-" + corner + ".png)" }} />
      </div>)}
      <div className={styles.emblemCopy}>
        <span aria-hidden="true" className={styles.archiveEyebrow}>DIGITAL MERCHANT ARCHIVE</span>
        <span aria-hidden="true" className={styles.archiveWordmark}>acc re<span>.</span></span>
        <div aria-hidden="true" className={styles.archiveRule}><i /><span /><i /></div>
        <p className={styles.archiveMessage}>{message}<span className={styles.archiveEllipsis} aria-hidden="true">…</span></p>
      </div>
    </div>
  </div>;
}
