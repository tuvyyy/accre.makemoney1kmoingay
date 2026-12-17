"use client";

import { ArrowRight, Flame, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { durationPattern } from "@/lib/catalogue-duration";
import { rememberEnvelopeOrigin } from "@/lib/envelope-origin";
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
  sold?: string | null;
  stock?: { text: string; low: boolean } | null;
};

type EnvelopeProductCardProps = {
  attention?: boolean;
  compactOnMobile?: boolean;
  product: EnvelopeProduct;
  onOpen?: () => void;
  /** Renders the "Mua ngay" control (e.g. a checkout link); without it the button opens the letter like the card. */
  renderBuy?: (buy: { children: ReactNode; className: string }) => ReactNode;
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

const warrantyPattern = /\b(?:không\s+)?(?:bảo\s*hành|warranty|bhf|bh)(?=\b|\d)\s*(?:full|login|\d+(?:[.,]\d+)?\s*(?:giờ|hours?|h|ngày|days?|d|tháng|thang|months?|năm|nam|years?))?/giu;

// Durations belong in the heading. Keep other variant notes and offers below it.
function getVariant(source: string, duration?: string, warranty?: string) {
  const parts: string[] = [];
  const add = (value: string | undefined) => {
    const text = value?.replace(/\s+/g, " ").trim();
    if (!text) return;
    const lower = text.toLocaleLowerCase("vi-VN");
    if (parts.some((part) => part.toLocaleLowerCase("vi-VN").includes(lower) || lower.includes(part.toLocaleLowerCase("vi-VN")))) return;
    parts.push(text);
  };
  for (const match of source.matchAll(/\(([^)]+)\)/gu)) {
    let note = match[1];
    if (warranty) note = note.replace(warrantyPattern, "");
    if (duration && !note.match(warrantyPattern)) note = note.replace(durationPattern, "");
    add(note.replace(/^[\s·,|:–—-]+|[\s·,|:–—-]+$/gu, ""));
  }
  add(source.match(/\bmua\s*\d+\s*tặng\s*\d+\b/iu)?.[0]);
  return parts.slice(0, 2).join(" · ");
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
  collect(warrantyPattern);
  collect(
    /\b(?:shop\s*giao|admin\s*giao|giao\s*tự\s*động|mail\s*riêng)\b/giu,
  );
  if (product.duration) collect(durationPattern);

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
        .replace(/^[-–—|•·,.:]+\s*|\s*[-–—|•·,.:]+$/gu, ""),
    ),
  );

  const titleSegments = title
    .split(/\s*\+\s*/u)
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (titleSegments.length > 2) {
    title = titleSegments.slice(0, 2).join(" + ");
  }

  const name = title || source;
  const duration = title ? product.duration : undefined;
  return {
    name,
    duration,
    displayTitle: duration ? `${name} · ${duration}` : name,
    variant: getVariant(source, product.duration, product.warranty),
  };
}

function ProductPostage({ product }: { product: EnvelopeProduct }) {
  const source = product.image || "/brand/acc-re-logo.png";
  const isPhoto = product.imageKind === "photo";

  return (
    <div aria-hidden="true" className={styles.postage} data-envelope-postage>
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
  renderBuy,
}: EnvelopeProductCardProps) {
  const heading = getProductHeading(product);
  const [opening, setOpening] = useState(false);
  const envelopeRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  // Hop, break the seal, flip the flap and pop the letter out; the detail envelope then grows out of this card.
  const handleOpen = () => {
    if (!onOpen || opening) return;
    if (envelopeRef.current) rememberEnvelopeOrigin(envelopeRef.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onOpen();
      return;
    }
    setOpening(true);
    timerRef.current = window.setTimeout(() => {
      onOpen();
      timerRef.current = window.setTimeout(() => setOpening(false), 900);
    }, 760);
  };
  const unavailable = product.status === "unavailable";
  const lowStock = !unavailable && product.stock?.low ? product.stock.text : null;

  return (
    <article
      className={`${styles.cardShell}${compactOnMobile ? ` ${styles.compactMobile}` : ""}${
        attention ? ` ${styles.attention}` : ""
      }${unavailable ? ` ${styles.unavailable}` : ""}${opening ? ` ${styles.opening}` : ""}`}
      data-featured={product.featured ? "true" : undefined}
      data-status={product.status ?? "available"}
    >
      <div className={styles.envelope} ref={envelopeRef}>
        <div aria-hidden="true" className="contents" data-envelope-artwork>
          <div className={styles.envelopeBack} />
          <div className={styles.letterPeek} />
          <div className={styles.frontPocket} />
          <div className={styles.closedFlap} />
        </div>
        <ProductPostage product={product} />
        {product.featured ? <div className={styles.featuredStamp}><Flame aria-hidden="true" />Bán chạy</div> : null}
        {unavailable ? <div className={styles.soldOutMark}>Hết hàng</div> : null}
      </div>

      <div className={styles.info}>
        <div className={styles.heading}>
          <h3 className={styles.title} title={heading.displayTitle}>{heading.name}</h3>
          {(heading.duration || product.warranty) && <p className={styles.meta}>
            {heading.duration && <span className={styles.duration}>{heading.duration}</span>}
            {product.warranty && <span className={styles.warranty}>
              <ShieldCheck aria-hidden="true" size={14} />
              {product.warranty}
            </span>}
          </p>}
          {(heading.variant || lowStock) && <p className={styles.variant}>
            {heading.variant && <span>{heading.variant}</span>}
            {lowStock && <span data-tone="low">{lowStock}</span>}
          </p>}
        </div>
        <div className={styles.actionRail}>
          <strong className={styles.price}>{formatPrice(product.price)}</strong>
          {!unavailable && (renderBuy ? (
            renderBuy({
              className: styles.actionButton,
              children: (
                <>
                  <span>Mua ngay</span>
                  <ArrowRight aria-hidden="true" />
                </>
              ),
            })
          ) : (
            <button
              aria-label={`Xem và mua ${heading.displayTitle}`}
              className={styles.actionButton}
              onClick={handleOpen}
              type="button"
            >
              <span>Mua ngay</span>
              <ArrowRight aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      <button
        aria-label={`Mở thư sản phẩm ${heading.displayTitle}`}
        className={styles.clickTarget}
        onClick={handleOpen}
        type="button"
      />
    </article>
  );
}
