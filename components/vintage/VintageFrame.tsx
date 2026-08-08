import Image from "next/image";
import styles from "@/components/vintage/vintage-frame.module.css";

const FRAME_PATH = "/vintage-frame";

export function VintageFrame({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`${styles.frame} ${className}`.trim()}>
      <span className={`${styles.line} ${styles.topLeftLine}`} />
      <span className={`${styles.line} ${styles.topRightLine}`} />
      <span className={`${styles.line} ${styles.bottomLeftLine}`} />
      <span className={`${styles.line} ${styles.bottomRightLine}`} />
      <span className={`${styles.line} ${styles.leftTopLine}`} />
      <span className={`${styles.line} ${styles.leftBottomLine}`} />
      <span className={`${styles.line} ${styles.rightTopLine}`} />
      <span className={`${styles.line} ${styles.rightBottomLine}`} />

      <Image
        alt=""
        className={`${styles.corner} ${styles.cornerTopLeft}`}
        height={162}
        priority
        src={`${FRAME_PATH}/corner-tl.png`}
        unoptimized
        width={158}
      />
      <Image
        alt=""
        className={`${styles.corner} ${styles.cornerTopRight}`}
        height={162}
        priority
        src={`${FRAME_PATH}/corner-tr.png`}
        unoptimized
        width={158}
      />
      <Image
        alt=""
        className={`${styles.corner} ${styles.cornerBottomLeft}`}
        height={162}
        priority
        src={`${FRAME_PATH}/corner-bl.png`}
        unoptimized
        width={158}
      />
      <Image
        alt=""
        className={`${styles.corner} ${styles.cornerBottomRight}`}
        height={162}
        priority
        src={`${FRAME_PATH}/corner-br.png`}
        unoptimized
        width={158}
      />

      <Image
        alt=""
        className={`${styles.horizontalOrnament} ${styles.ornamentTop}`}
        height={51}
        priority
        src={`${FRAME_PATH}/ornament-top.png`}
        unoptimized
        width={214}
      />
      <Image
        alt=""
        className={`${styles.horizontalOrnament} ${styles.ornamentBottom}`}
        height={50}
        priority
        src={`${FRAME_PATH}/ornament-bottom.png`}
        unoptimized
        width={214}
      />
      <Image
        alt=""
        className={`${styles.verticalOrnament} ${styles.ornamentLeft}`}
        height={170}
        priority
        src={`${FRAME_PATH}/ornament-left.png`}
        unoptimized
        width={51}
      />
      <Image
        alt=""
        className={`${styles.verticalOrnament} ${styles.ornamentRight}`}
        height={170}
        priority
        src={`${FRAME_PATH}/ornament-right.png`}
        unoptimized
        width={50}
      />
    </div>
  );
}
