"use client";

import {
  ArrowRight,
  Clock3,
  Headphones,
  PackageCheck,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { FormattedProductDescription } from "@/components/shop/FormattedProductDescription";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import { ProductPurchaseButton } from "@/components/shop/ProductPurchaseButton";
import type { VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import styles from "@/components/vintage/product-detail-envelope.module.css";
import { takeEnvelopeOrigin } from "@/lib/envelope-origin";
import { formatCurrency } from "@/lib/utils";
import { displayWarrantyPolicy } from "@/lib/warranty";
import { soldLabel, stockLabel } from "@/lib/product-stats";

const RELATED_LIMIT = 3;
const STAGE_MAX_WIDTH = 720;

/** Offset and scale that place the detail envelope over the clicked card. */
function readCardOrigin(): CSSProperties | null {
  const origin = takeEnvelopeOrigin();
  if (!origin) return null;
  const stageWidth = Math.min(STAGE_MAX_WIDTH, window.innerWidth - 32);
  return {
    "--from-x": `${Math.round(origin.x - window.innerWidth / 2)}px`,
    "--from-y": `${Math.round(origin.y - window.innerHeight / 2)}px`,
    "--from-scale": Math.min(1, origin.width / stageWidth).toFixed(3),
  } as CSSProperties;
}

function isUnavailable(product: VintageProductPresentation) {
  return product.stock_status === "OUT_OF_STOCK" || product.stock_status === "DISABLED";
}

/** Same category first, then best sellers; in-stock items only. */
export function pickRelatedProducts(
  product: VintageProductPresentation,
  catalogue: VintageProductPresentation[],
) {
  const candidates = catalogue
    .filter((item) => item.id !== product.id && !isUnavailable(item))
    .sort((a, b) => (b.sold_count ?? 0) - (a.sold_count ?? 0));
  const sameCategory = candidates.filter((item) => item.displayCategory === product.displayCategory);
  const others = candidates.filter((item) => item.displayCategory !== product.displayCategory);
  return [...sameCategory, ...others].slice(0, RELATED_LIMIT);
}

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

export function EnvelopeFrontPocket({ children }: { children?: ReactNode }) {
  return (
    <div className={styles.frontPocket}>
      <div aria-hidden="true" className={styles.frontPocketLeftFold} />
      <div aria-hidden="true" className={styles.frontPocketRightFold} />
      {children}
    </div>
  );
}

export function EnvelopeLetter({ children }: { children: ReactNode }) {
  return (
    <div className={styles.letterTravelClip}>
      <section className={styles.letterLayer}>
        <div className={styles.letterPaper} id="product-letter-paper">
          <div className={styles.letterContent}>{children}</div>
        </div>
      </section>
    </div>
  );
}

export function ProductDetailContent({
  onSelect,
  product,
  related = [],
  status,
}: {
  onSelect?: (product: VintageProductPresentation) => void;
  product: VintageProductPresentation;
  related?: VintageProductPresentation[];
  status: ProductStatus;
}) {
  const sold = soldLabel(product.sold_count);
  const stock = stockLabel(product);
  const warranty =
    displayWarrantyPolicy(product.warranty_policy) || "Theo mô tả sản phẩm";
  const support =
    product.support_level && product.support_level !== "STANDARD"
      ? product.support_level
      : "Hỗ trợ sau mua";
  const artwork = resolveProductArtwork(product);
  const rows = [
    { icon: ShieldCheck, label: "Bảo hành", value: warranty },
    { icon: PackageCheck, label: "Bàn giao", value: getDelivery(product) },
    { icon: Headphones, label: "Hỗ trợ", value: support },
    { icon: Clock3, label: "Số lượng", value: "01 sản phẩm" },
  ];

  return (
    <div className={styles.content}>
      <header className={styles.letterHeader}>
        <div className={styles.letterTitle}>
          <span className={styles.letterCategory}>{product.displayCategory}</span>
          <h2 id="product-detail-title">{product.name}</h2>
          <div className={styles.statLine}>
            <span
              className={`${styles.statusBadge}${status.unavailable ? ` ${styles.statusBadgeOff}` : ""}`}
            >
              {status.label}
            </span>
            {stock ? (
              <span className={stock.low ? styles.statLow : undefined}>{stock.text}</span>
            ) : null}
            {sold ? <span>{sold}</span> : null}
          </div>
        </div>
        <div aria-hidden="true" className={styles.letterStamp}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            className={artwork.kind === "photo" ? styles.letterStampPhoto : undefined}
            src={artwork.src}
          />
        </div>
      </header>

      <section className={styles.description}>
        <h3>Mô tả</h3>
        <FormattedProductDescription
          className={styles.descriptionContent}
          fallback={product.displayNote || "Thông tin sản phẩm sẽ được shop xác nhận khi xử lý đơn hàng."}
          value={product.description}
        />
      </section>

      <section className={styles.infoSection}>
        <h3>Thông tin bàn giao</h3>
        <dl className={styles.ledger}>
          {rows.map(({ icon: Icon, label, value }) => (
            <div key={label}>
              <dt><Icon aria-hidden="true" />{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {related.length > 0 && onSelect ? (
        <section className={styles.related} aria-labelledby="related-products-title">
          <h3 id="related-products-title">Có thể bạn cũng cần</h3>
          <div className={styles.relatedList}>
            {related.map((item) => {
              const art = resolveProductArtwork(item);
              return (
                <button
                  className={styles.relatedItem}
                  key={item.id}
                  onClick={() => onSelect(item)}
                  type="button"
                >
                  <span aria-hidden="true" className={styles.relatedStamp}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img alt="" loading="lazy" src={art.src} />
                  </span>
                  <span className={styles.relatedName}>{item.name}</span>
                  <span className={styles.relatedPrice}>{formatCurrency(item.sell_price)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <aside className={styles.note}>
        Kiểm tra đúng sản phẩm, bảo hành và cách bàn giao trước khi thanh toán.
      </aside>
    </div>
  );
}

function ProductPocketSummary({
  product,
  status,
}: {
  product: VintageProductPresentation;
  status: ProductStatus;
}) {
  return (
    <div className={styles.pocketSummary}>
      <div className={styles.pocketActionRow}>
        <div className={styles.pocketPrice}>
          <small>GIÁ BÁN</small>
          <strong>{formatCurrency(product.sell_price)}</strong>
        </div>
        {status.unavailable ? (
          <span className={styles.unavailableAction}>
            {product.stock_status === "DISABLED" ? "Đang tạm ngưng" : "Đã hết hàng"}
          </span>
        ) : (
          <ProductPurchaseButton
            checkoutInputMode={product.checkout_input_mode}
            productSlug={product.slug}
            source="product_detail"
          >
            MUA NGAY
            <ArrowRight aria-hidden="true" size={16} />
          </ProductPurchaseButton>
        )}
      </div>
    </div>
  );
}

export function EnvelopeShell({
  children,
  fromCard,
  onClose,
  phase,
  pocketContent,
  swapping = false,
}: {
  children: ReactNode;
  fromCard?: CSSProperties | null;
  onClose: () => void;
  phase: EnvelopePhase;
  pocketContent?: ReactNode;
  swapping?: boolean;
}) {
  return (
    <article
      aria-labelledby="product-detail-title"
      aria-modal="true"
      className={styles.envelopeModalStage}
      data-from-card={fromCard ? "true" : undefined}
      data-phase={phase}
      data-swapping={swapping ? "true" : undefined}
      role="dialog"
      style={fromCard ?? undefined}
    >
      <div className={styles.envelopeObject}>
        <EnvelopeBack />
        <EnvelopeFlap />
        {children}
        <EnvelopeFrontPocket>{pocketContent}</EnvelopeFrontPocket>
      </div>
      <button
        aria-label="Đóng chi tiết sản phẩm"
        autoFocus
        className={styles.closeLetterButton}
        onClick={onClose}
        title="Đóng"
        type="button"
      >
        <X aria-hidden="true" size={17} />
      </button>
    </article>
  );
}

export function ProductDetailEnvelopeModal({
  catalogue = [],
  onClose,
  onSelect,
  product,
}: {
  catalogue?: VintageProductPresentation[];
  onClose: () => void;
  onSelect?: (product: VintageProductPresentation) => void;
  product: VintageProductPresentation | null;
}) {
  // Opened from a card: that card already broke its seal and lifted the flap,
  // so this envelope grows out of it already open instead of replaying the opening.
  const [fromCard] = useState(() => (product ? readCardOrigin() : null));
  const [phase, setPhase] = useState<EnvelopePhase>(fromCard ? "opening-flap" : "closed");
  const [shown, setShown] = useState(product);
  const isOpen = Boolean(product);
  // While a related product is being swapped in, the old letter slides down first.
  const swapping = Boolean(product && shown && product.id !== shown.id);
  const phaseRef = useRef<EnvelopePhase>(fromCard ? "opening-flap" : "closed");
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
      schedule(() => transitionPhase("closing-flap"), 320);
    }
    schedule(() => onCloseRef.current(), 760);
  }, [clearTimers, schedule, transitionPhase]);

  // Switching to a related product keeps the envelope open and re-slides the letter.
  useEffect(() => {
    if (!product || !shown || shown.id === product.id) return;
    const timer = window.setTimeout(() => {
      setShown(product);
      document.getElementById("product-letter-paper")?.scrollTo({ top: 0 });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [product, shown]);

  useEffect(() => {
    if (!isOpen) return;

    closingRef.current = false;
    const previousActiveElement = document.activeElement as HTMLElement | null;
    const scroller = document.getElementById("customer-content-scroller");
    const previousScrollerOverflow = scroller?.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };

    if (scroller) scroller.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    if (fromCard) {
      schedule(() => transitionPhase("opening-letter"), 200);
      schedule(() => transitionPhase("open"), 760);
    } else {
      schedule(() => transitionPhase("opening-flap"), 240);
      schedule(() => transitionPhase("opening-letter"), 520);
      schedule(() => transitionPhase("open"), 1080);
    }

    return () => {
      clearTimers();
      if (scroller) scroller.style.overflow = previousScrollerOverflow ?? "";
      window.removeEventListener("keydown", onKeyDown);
      previousActiveElement?.focus();
    };
  }, [clearTimers, fromCard, isOpen, requestClose, schedule, transitionPhase]);

  const current = shown ?? product;
  if (!product || !current || typeof document === "undefined") return null;

  const status = getStatus(current);
  const related = pickRelatedProducts(current, catalogue);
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
          fromCard={fromCard}
          onClose={requestClose}
          phase={phase}
          pocketContent={<ProductPocketSummary product={current} status={status} />}
          swapping={swapping}
        >
          <EnvelopeLetter>
            <ProductDetailContent onSelect={onSelect} product={current} related={related} status={status} />
          </EnvelopeLetter>
        </EnvelopeShell>
      </div>
    </>,
    document.body,
  );
}
