"use client";

import {
  ArrowRight,
  Check,
  Clock3,
  Headphones,
  PackageCheck,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import type { VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import styles from "@/components/vintage/product-detail-envelope.module.css";
import { formatCurrency } from "@/lib/utils";
import { trackActivity } from "@/lib/tracking/client";
import { displayWarrantyPolicy } from "@/lib/warranty";

type ProductStatus = { label: string; unavailable: boolean };

type EnvelopePhase =
  | "closed"
  | "opening-flap"
  | "opening-letter"
  | "open"
  | "closing-letter"
  | "closing-flap";

function getStatus(product: VintageProductPresentation): ProductStatus {
  if (product.stock_status === "OUT_OF_STOCK") {
    return { label: "Hết hàng", unavailable: true };
  }
  if (product.stock_status === "DISABLED") {
    return { label: "Tạm ngưng", unavailable: true };
  }
  if (product.stock_status === "CONTACT") {
    return { label: "Admin xử lý", unavailable: false };
  }
  return { label: "Còn hàng", unavailable: false };
}

function getDelivery(product: VintageProductPresentation) {
  if (product.stock_status === "CONTACT") return "Admin chuẩn bị và giao sau";
  return product.fulfillment_type === "API"
    ? "Giao tự động sau thanh toán"
    : "Shop xử lý sau thanh toán";
}

function getCategoryTag(category: string) {
  const normalized = category.toLocaleLowerCase("vi-VN");
  if (normalized.includes("mail")) return "DIGITAL MAIL";
  if (normalized.includes("ai")) return "AI SERVICE";
  if (normalized.includes("design")) return "DESIGN TOOL";
  return "DIGITAL ACCESS";
}

function getDuration(name: string) {
  const match = name.match(
    /(\d+(?:[.,]\d+)?)\s*(giờ|hour|hours|h|ngày|day|days|d|tháng|thang|month|months|năm|nam|year|years)\b/iu,
  );
  return match ? `${match[1]} ${match[2]}` : "Theo mô tả";
}

function descriptionLines(product: VintageProductPresentation) {
  const source =
    product.description?.trim() ||
    product.displayNote?.trim() ||
    "Thông tin sản phẩm sẽ được shop xác nhận khi xử lý đơn hàng.";
  const lines = source
    .split(/\r?\n|(?<=[.!?])\s+/u)
    .map((line) => line.replace(/^[-•–]\s*/u, "").trim())
    .filter(Boolean);

  return (lines.length > 0 ? lines : [source]).slice(0, 4);
}

export function EnvelopeFlap() {
  return (
    <div aria-hidden="true" className={styles.topFlapLayer}>
      <div className={styles.topFlapPaper} />
    </div>
  );
}

export function EnvelopeBack() {
  return <div aria-hidden="true" className={styles.envelopeBackBody} />;
}

export function EnvelopeFrontPocket() {
  return (
    <div aria-hidden="true" className={styles.frontPocket}>
      <div className={styles.frontPocketLeftFold} />
      <div className={styles.frontPocketRightFold} />
    </div>
  );
}

export function EnvelopeLetter({ children }: { children: ReactNode }) {
  return (
    <section className={styles.letterLayer}>
      <div className={styles.letterPaper}>
        <div className={styles.letterContent}>{children}</div>
      </div>
    </section>
  );
}

export function ProductDetailContent({
  product,
  status,
}: {
  product: VintageProductPresentation;
  status: ProductStatus;
}) {
  const artwork = resolveProductArtwork(product);
  const warranty =
    displayWarrantyPolicy(product.warranty_policy) || "Theo mô tả sản phẩm";
  const support =
    product.support_level && product.support_level !== "STANDARD"
      ? product.support_level
      : "Hỗ trợ sau mua";

  return (
    <div className={styles.content}>
      <div className={styles.caption}>CHI TIẾT SẢN PHẨM</div>

      <header className={styles.productHeader}>
        <span className={styles.productMark}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" src={artwork.src} />
        </span>
        <div className={styles.productIdentity}>
          <h2>{product.name}</h2>
          <div className={styles.metaRow}>
            <span>{getDuration(product.name)}</span>
            <span>{getCategoryTag(product.displayCategory)}</span>
            <span>#{product.id.slice(0, 8).toUpperCase()}</span>
          </div>
        </div>
        <span
          className={status.unavailable ? styles.statusDanger : styles.statusSuccess}
        >
          <Check aria-hidden="true" size={12} />
          {status.label}
        </span>
      </header>

      <section className={styles.description}>
        <h3>MÔ TẢ NGẮN</h3>
        <ul>
          {descriptionLines(product).map((line, index) => (
            <li key={`${index}-${line}`}>{line}</li>
          ))}
        </ul>
      </section>

      <section className={styles.infoSection}>
        <h3>THÔNG TIN BÀN GIAO</h3>
        <div className={styles.infoGrid}>
          <div>
            <ShieldCheck aria-hidden="true" />
            <span><small>Bảo hành</small><strong>{warranty}</strong></span>
          </div>
          <div>
            <PackageCheck aria-hidden="true" />
            <span><small>Phương thức giao</small><strong>{getDelivery(product)}</strong></span>
          </div>
          <div>
            <Headphones aria-hidden="true" />
            <span><small>Hỗ trợ</small><strong>{support}</strong></span>
          </div>
          <div>
            <Clock3 aria-hidden="true" />
            <span><small>Số lượng</small><strong>01 sản phẩm</strong></span>
          </div>
        </div>
      </section>

      <aside className={styles.note}>
        <strong>LƯU Ý</strong>
        <span>Kiểm tra đúng sản phẩm, bảo hành và phương thức giao trước khi thanh toán.</span>
      </aside>

      <footer className={styles.letterFooter}>
        <div>
          <small>GIÁ BÁN</small>
          <strong>{formatCurrency(product.sell_price)}</strong>
        </div>
        {status.unavailable ? (
          <span className={styles.unavailableAction}>
            {product.stock_status === "DISABLED" ? "Đang tạm ngưng" : "Đã hết hàng"}
          </span>
        ) : (
          <Link
            href={`/checkout/${product.slug}`}
            onClick={() => trackActivity("BUY_CLICK", {
              path: window.location.pathname,
              productSlug: product.slug,
              source: "product_detail",
            })}
          >
            MUA NGAY
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
        )}
      </footer>
    </div>
  );
}

export function EnvelopeShell({
  children,
  onClose,
  phase,
}: {
  children: ReactNode;
  onClose: () => void;
  phase: EnvelopePhase;
}) {
  return (
    <article
      aria-label="Chi tiết sản phẩm"
      aria-modal="true"
      className={styles.envelopeModalStage}
      data-phase={phase}
      role="dialog"
    >
      <div className={styles.envelopeObject}>
        <EnvelopeBack />
        <EnvelopeFlap />
        {children}
        <EnvelopeFrontPocket />
      </div>
      <button
        autoFocus
        className={styles.closeLetterButton}
        onClick={onClose}
        type="button"
      >
        Đóng
        <X aria-hidden="true" size={14} />
      </button>
    </article>
  );
}

export function ProductDetailEnvelopeModal({
  onClose,
  product,
}: {
  onClose: () => void;
  product: VintageProductPresentation | null;
}) {
  const [phase, setPhase] = useState<EnvelopePhase>("closed");
  const phaseRef = useRef<EnvelopePhase>("closed");
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current = [];
  }, []);

  const schedule = useCallback((callback: () => void, delay: number) => {
    const timer = window.setTimeout(callback, delay);
    timersRef.current.push(timer);
  }, []);

  const transitionPhase = useCallback((nextPhase: EnvelopePhase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    clearTimers();
    const letterHasStarted =
      phaseRef.current === "opening-letter" || phaseRef.current === "open";
    transitionPhase(letterHasStarted ? "closing-letter" : "closing-flap");
    if (letterHasStarted) {
      schedule(() => transitionPhase("closing-flap"), 360);
    }
    schedule(() => onCloseRef.current(), 720);
  }, [clearTimers, schedule, transitionPhase]);

  useEffect(() => {
    if (!product) return;

    closingRef.current = false;
    const previousActiveElement = document.activeElement as HTMLElement | null;
    const scroller = document.getElementById("customer-content-scroller");
    const previousScrollerOverflow = scroller?.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };

    if (scroller) scroller.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    schedule(() => transitionPhase("opening-flap"), 140);
    schedule(() => transitionPhase("opening-letter"), 300);
    schedule(() => transitionPhase("open"), 680);

    return () => {
      clearTimers();
      if (scroller) scroller.style.overflow = previousScrollerOverflow ?? "";
      window.removeEventListener("keydown", onKeyDown);
      previousActiveElement?.focus();
    };
  }, [clearTimers, product, requestClose, schedule, transitionPhase]);

  if (!product || typeof document === "undefined") return null;

  const status = getStatus(product);
  const closing = phase === "closing-letter" || phase === "closing-flap";

  return createPortal(
    <>
      <button
        aria-label="Đóng chi tiết sản phẩm"
        className={`${styles.backdrop}${closing ? ` ${styles.backdropClosing}` : ""}`}
        onClick={requestClose}
        tabIndex={-1}
        type="button"
      />
      <div className={styles.layer}>
        <EnvelopeShell
          onClose={requestClose}
          phase={phase}
        >
          <EnvelopeLetter>
            <ProductDetailContent product={product} status={status} />
          </EnvelopeLetter>
        </EnvelopeShell>
      </div>
    </>,
    document.body,
  );
}
