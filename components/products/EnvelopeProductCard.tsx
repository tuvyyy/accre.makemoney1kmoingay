"use client";

import { ArrowRight } from "lucide-react";
import styles from "@/components/products/envelope-product-card.module.css";

export type EnvelopeProduct = {
  id: string;
  name: string;
  category: string;
  duration?: string;
  price: number | string;
  image?: string;
  imageKind?: "logo" | "photo";
  status?: "available" | "contact" | "unavailable";
  warranty?: string;
  delivery?: string;
  featured?: boolean;
  tag?: string;
};

type EnvelopeProductCardProps = {
  attention?: boolean;
  compactOnMobile?: boolean;
  product: EnvelopeProduct;
  onOpen?: () => void;
};

function formatPrice(price: EnvelopeProduct["price"]) {
  if (typeof price === "number") {
    return `${new Intl.NumberFormat("vi-VN").format(price)}đ`;
  }
  return price;
}

type HeadingMetaMatch = {
  end: number;
  start: number;
};

function normalizeAllCapsTitle(value: string) {
  const letters = value.replace(/[^\p{L}]/gu, "");
  if (!letters || letters !== letters.toLocaleUpperCase("vi-VN")) return value;

  const acronyms = new Set([
    "AI",
    "API",
    "CGV",
    "GPT",
    "HMA",
    "HOTMAIL",
    "OTP",
    "PC",
    "UPI",
    "VPN",
  ]);
  return value
    .toLocaleLowerCase("vi-VN")
    .split(/\s+/)
    .map((word, index) => {
      const bareWord = word.replace(/[^\p{L}\p{N}]/gu, "");
      if (acronyms.has(bareWord.toLocaleUpperCase("vi-VN"))) {
        return word.replace(bareWord, bareWord.toLocaleUpperCase("vi-VN"));
      }
      if (index !== 0) return word;
      return word.charAt(0).toLocaleUpperCase("vi-VN") + word.slice(1);
    })
    .join(" ");
}

function normalizeProductCasing(value: string) {
  return value
    .replace(/\bgpt\s+plus\s+hàng\s+mail\s+hotmail\b/giu, "GPT Plus Hotmail")
    .replace(/\bchat\s*gpt\b/giu, "Chat GPT")
    .replace(/\bgpt\s+plus\b/giu, "GPT Plus")
    .replace(/\bgemini\s+pro\b/giu, "Gemini Pro")
    .replace(/\bfigma\s+edu\b/giu, "Figma Edu")
    .replace(/\bnotebooklm\b/giu, "NotebookLM")
    .replace(/\bicloud\b/giu, "iCloud")
    .replace(/\bcodex\b/giu, "Codex");
}

function getShortCategory(category: string) {
  const normalized = category.replace(/\s+/g, " ").trim();
  const uppercase = normalized.toLocaleUpperCase("vi-VN");

  if (uppercase.includes("CHAT GPT")) return "CHAT GPT";
  if (uppercase.includes("CHATGPT")) return "CHATGPT";
  if (uppercase.includes("VOUCHER")) return "VOUCHER";
  if (uppercase.includes("STREAM")) return "STREAMING";
  if (uppercase.includes("DESIGN")) return "DESIGN";
  if (uppercase.includes("DIGITAL")) return "DIGITAL";
  if (uppercase.includes("CLOUD")) return "CLOUD";
  if (uppercase.includes("MAIL")) return "MAIL";
  if (uppercase.includes("AI")) return "AI";

  return uppercase.split(/[\s/|•-]+/u).filter(Boolean).slice(0, 2).join(" ");
}

function getProductHeading(product: EnvelopeProduct) {
  const source = product.name.replace(/\s+/g, " ").trim();
  const matches: HeadingMetaMatch[] = [];

  const collect = (pattern: RegExp) => {
    for (const match of source.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (matches.some((item) => start < item.end && end > item.start)) continue;
      matches.push({ end, start });
    }
  };

  collect(/\(([^)]+)\)/gu);
  collect(/\bmua\s*(\d+)\s*tặng\s*(\d+)\b/giu);
  collect(/\bchính\s*chủ\b/giu);
  collect(
    /\b(?:bảo\s*hành|warranty|bhf|bh)\s*(?:full|login|(?:\d+(?:[.,]\d+)?)\s*(?:giờ|hour|hours|h|ngày|day|days|d|tháng|thang|month|months|năm|nam|year|years))?/giu,
  );
  collect(
    /\b(?:shop\s*giao|admin\s*giao|giao\s*tự\s*động|mail\s*riêng)\b/giu,
  );
  collect(
    /(?:\d+(?:[.,]\d+)?)\s*(?:giờ|hour|hours|h|ngày|day|days|d|tháng|thang|month|months|năm|nam|year|years)\b/giu,
  );

  let title = normalizeProductCasing(
    normalizeAllCapsTitle(
      matches
        .sort((a, b) => a.start - b.start)
        .reduceRight(
          (value, match) =>
            `${value.slice(0, match.start)} ${value.slice(match.end)}`,
          source,
        )
        .replace(/^link\s+/iu, "")
        .replace(/\[\s*\]|\(\s*\)/gu, " ")
        .replace(/\s+[-–—|•]\s+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^[-–—|•,.:]+\s*|\s*[-–—|•,.:]+$/gu, ""),
    ),
  );

  const titleSegments = title
    .split(/\s*\+\s*/u)
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (titleSegments.length > 2) {
    title = titleSegments.slice(0, 2).join(" + ");
  }

  return {
    displayTitle: title || source,
    shortCategory: getShortCategory(product.category),
  };
}

function WaxSeal() {
  return (
    <svg aria-hidden="true" className={styles.waxSealArtwork} viewBox="0 0 100 100">
      <defs>
        <radialGradient id="catalogue-wax-body" cx="34%" cy="28%" r="76%">
          <stop offset="0%" stopColor="#a84d55" />
          <stop offset="35%" stopColor="#842f3d" />
          <stop offset="72%" stopColor="#641f2d" />
          <stop offset="100%" stopColor="#481522" />
        </radialGradient>
        <radialGradient id="catalogue-wax-shine" cx="32%" cy="22%" r="58%">
          <stop offset="0%" stopColor="#f3b7a8" stopOpacity="0.42" />
          <stop offset="55%" stopColor="#d57672" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#9d3945" stopOpacity="0" />
        </radialGradient>
        <filter id="catalogue-wax-pressed" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur in="SourceAlpha" result="blur" stdDeviation="2.2" />
          <feOffset dx="0.7" dy="1.5" result="offsetBlur" />
          <feComposite
            in="offsetBlur"
            in2="SourceAlpha"
            operator="out"
            result="innerShadow"
          />
          <feColorMatrix
            in="innerShadow"
            result="innerShadowColor"
            values="0 0 0 0 0.12 0 0 0 0 0.02 0 0 0 0 0.04 0 0 0 0.78 0"
          />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="innerShadowColor" />
          </feMerge>
        </filter>
      </defs>
      <g filter="url(#catalogue-wax-pressed)">
        <path
          d="M50 5c7.7 0 12.2-3.4 18.4-.7 6.8 3 8.4 8.8 14.5 12.6 6.4 4 10.4 6.5 9.8 14-.5 6.8 3.3 11.7 1.8 18.2-1.5 6.7-7 9.6-9.8 15.3-3 6.1-2.7 12.5-8.9 16.5-5.8 3.7-11.5 1.7-17.8 4.7-6 2.8-10.6 7-17 4.4-6.2-2.5-7.8-8.5-14.1-11.3-6.2-2.8-12.5-2.6-16.3-8.5-3.8-5.8-1.3-11.5-3.5-18C5 45.8.9 41.2 3.8 34.8c2.8-6.2 8.9-7.8 11.6-14.1 2.8-6.4 2.2-12.3 8.5-15.5 6-3 11.1.5 17.2-.8C44.4 3.7 47 5 50 5z"
          fill="url(#catalogue-wax-body)"
        />
        <circle
          cx="50"
          cy="50"
          fill="none"
          r="31"
          stroke="#43141f"
          strokeOpacity="0.72"
          strokeWidth="2.3"
        />
        <circle
          cx="50"
          cy="50"
          fill="none"
          r="27.5"
          stroke="#bd6870"
          strokeOpacity="0.2"
          strokeWidth="1"
        />
        <circle cx="50" cy="50" fill="url(#catalogue-wax-shine)" r="42" />
      </g>
      <path
        d="M24 33c7-12 20-18 33-16"
        fill="none"
        stroke="#f1b0a4"
        strokeLinecap="round"
        strokeOpacity="0.38"
        strokeWidth="3.2"
      />
      <text
        fill="#ddc28d"
        fontFamily="Georgia, serif"
        fontSize="30"
        fontWeight="700"
        letterSpacing="-2"
        textAnchor="middle"
        x="50"
        y="60"
      >
        AR
      </text>
    </svg>
  );
}

function ProductPostage({ product }: { product: EnvelopeProduct }) {
  const source = product.image || "/brand/acc-re-logo.png";
  const isPhoto = product.imageKind === "photo";

  return (
    <div aria-hidden="true" className={styles.postage}>
      <div className={styles.postagePaper}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt=""
          className={`${styles.postageLogo}${
            isPhoto ? ` ${styles.postagePhoto}` : ""
          }`}
          decoding="async"
          loading="lazy"
          src={source}
        />
      </div>
    </div>
  );
}

export function EnvelopeProductCard({
  attention = false,
  compactOnMobile = false,
  product,
  onOpen,
}: EnvelopeProductCardProps) {
  const heading = getProductHeading(product);
  const unavailable = product.status === "unavailable";

  return (
    <article
      className={`${styles.cardShell}${compactOnMobile ? ` ${styles.compactMobile}` : ""}${
        attention ? ` ${styles.attention}` : ""
      }${unavailable ? ` ${styles.unavailable}` : ""}`}
      data-status={product.status ?? "available"}
    >
      <div className={styles.envelopeCard}>
        <div aria-hidden="true" className={styles.envelopeBack} />

        <div aria-hidden="true" className={styles.frontPocket}>
          <svg preserveAspectRatio="none" viewBox="0 0 300 128">
            <polygon points="0,0 150,24 300,0 300,128 0,128" />
            <line x1="0" x2="150" y1="0" y2="24" />
            <line x1="300" x2="150" y1="0" y2="24" />
          </svg>
        </div>

        <div aria-hidden="true" className={styles.flapDepth} />
        <div aria-hidden="true" className={styles.closedFlap}>
          <svg preserveAspectRatio="none" viewBox="0 0 300 150">
            <polyline
              className={styles.flapFoldShadow}
              points="0,0 150,150 300,0"
            />
            <polyline
              className={styles.flapFoldHighlight}
              points="0,0 150,148 300,0"
            />
          </svg>
        </div>

        {product.featured ? (
          <div className={styles.featuredStamp}>Bán chạy</div>
        ) : null}

        <ProductPostage product={product} />

        <div aria-hidden="true" className={styles.waxSeal}>
          <WaxSeal />
        </div>

        <div className={styles.coverSummary}>
          <span className={styles.coverCategory}>{heading.shortCategory}</span>
          <h3>{heading.displayTitle}</h3>
          <div className={styles.actionRail}>
            <div className={styles.price}>
              <strong>{formatPrice(product.price)}</strong>
            </div>
            <button
              aria-label={`Xem và mua ${product.name}`}
              className={styles.actionButton}
              disabled={unavailable}
              onClick={onOpen}
              type="button"
            >
              <span>{unavailable ? "Hết hàng" : "Mua ngay"}</span>
              {!unavailable ? <ArrowRight aria-hidden="true" /> : null}
            </button>
          </div>
        </div>

        <button
          aria-label={`Mở thư sản phẩm ${product.name}`}
          className={styles.clickTarget}
          onClick={onOpen}
          type="button"
        />
      </div>
    </article>
  );
}
