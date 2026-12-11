"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
  // Low stock leads: it is the most urgent signal (phones show only the first item).
  const stats = [
    product.stock?.low ? { text: product.stock.text, tone: "low" } : null,
    product.sold ? { text: product.sold, tone: "sold" } : null,
    product.stock && !product.stock.low ? { text: product.stock.text, tone: "stock" } : null,
  ].filter(Boolean).slice(0, 2) as { text: string; tone: string }[];

  return (
    <article
      className={`${styles.cardShell}${compactOnMobile ? ` ${styles.compactMobile}` : ""}${
        attention ? ` ${styles.attention}` : ""
      }${unavailable ? ` ${styles.unavailable}` : ""}${opening ? ` ${styles.opening}` : ""}`}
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
        {product.featured ? <div aria-hidden="true" className={styles.featuredStamp}>Bán chạy</div> : null}
        {unavailable ? <div className={styles.soldOutMark}>Hết hàng</div> : null}
      </div>

      <div className={styles.info}>
        <div className={styles.infoTop}>
          <span className={styles.category}>{heading.shortCategory}</span>
          {product.duration ? <span className={styles.duration}>{product.duration}</span> : null}
        </div>
        <h3 className={styles.title} title={heading.displayTitle}>{heading.displayTitle}</h3>
        <p className={styles.stats}>
          {stats.length > 0
            ? stats.map((item) => (
                <span data-tone={item.tone} key={item.text}>{item.text}</span>
              ))
            : !unavailable && <span>{product.delivery ?? "Sẵn sàng giao"}</span>}
        </p>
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
              aria-label={`Xem và mua ${product.name}`}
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
        aria-label={`Mở thư sản phẩm ${product.name}`}
        className={styles.clickTarget}
        onClick={handleOpen}
        type="button"
      />
    </article>
  );
}
