import { Check, Shield, Zap } from "lucide-react";
import { formatCurrency, getShortDescription, getStockStatusLabel } from "@/lib/utils";
import type { Product } from "@/types";

const SERIF = "var(--font-store-serif)";
const MONO = "var(--font-store-mono)";
const grain =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E\")";

function productHue(product: Product) {
  const text = `${product.name} ${product.category ?? ""}`.toLowerCase();

  if (text.includes("youtube") || text.includes("netflix")) {
    return "#6b1111";
  }

  if (text.includes("mail") || text.includes("gmail") || text.includes("gpt")) {
    return "#1d4a3a";
  }

  if (text.includes("gemini") || text.includes("outlook")) {
    return "#1e3570";
  }

  if (text.includes("capcut") || text.includes("canva")) {
    return "#7a2a45";
  }

  return "#46297a";
}

export function OrderSummary({ product }: { product: Product }) {
  const originalPrice = product.compare_at_price && product.compare_at_price > product.sell_price
    ? product.compare_at_price
    : 0;
  const discount =
    originalPrice > product.sell_price
      ? Math.round(((originalPrice - product.sell_price) / originalPrice) * 100)
      : 0;

  return (
    <aside className="relative overflow-hidden rounded-3xl p-5 text-[#f4ecdc] shadow-[0_28px_80px_rgba(10,15,28,0.24)]" style={{ background: productHue(product) }}>
      <div className="absolute inset-0 opacity-25 mix-blend-overlay" style={{ backgroundImage: grain }} />
      <div className="pointer-events-none absolute right-4 top-3 opacity-15">
        <span className="text-[180px] font-light italic leading-none tracking-[-0.08em]" style={{ fontFamily: SERIF }}>
          {product.name.at(0)}
        </span>
      </div>

      <div className="relative">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-[9px] uppercase tracking-[0.3em] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
              Tóm tắt đơn
            </p>
            <h2 className="mt-2 text-3xl font-normal leading-none tracking-[-0.03em]" style={{ fontFamily: SERIF }}>
              {product.name}
            </h2>
          </div>
          <span className="rounded-full bg-[#ff5c39] px-2.5 py-1 text-[9px] uppercase tracking-[0.16em] text-[#0a0f1c]" style={{ fontFamily: MONO }}>
            {product.stock_status === "CONTACT"
              ? "Admin xử lý"
              : product.fulfillment_type === "API" ? "Tự động" : "Shop xử lý"}
          </span>
        </div>

        <p className="line-clamp-3 text-sm leading-6 text-[#f4ecdc]/70">
          {getShortDescription(product)}
        </p>

        <div className="mt-6 space-y-3">
          {[
            ["Giá gốc", originalPrice ? formatCurrency(originalPrice) : "Liên hệ", true],
            [`Giảm giá ${discount ? `-${discount}%` : ""}`, discount ? `-${formatCurrency(originalPrice - product.sell_price)}` : "0đ", false],
            ["Phí xử lý", "Miễn phí", false],
          ].map(([label, value, muted]) => (
            <div className="flex items-center justify-between gap-4" key={String(label)}>
              <span className="text-sm text-[#f4ecdc]/60" style={{ fontFamily: SERIF }}>
                {label}
              </span>
              <span
                className={muted ? "text-[#f4ecdc]/55 line-through" : "text-[#f4ecdc]"}
                style={{ fontFamily: MONO, fontSize: 13 }}
              >
                {value}
              </span>
            </div>
          ))}
          <div className="h-px bg-[#f4ecdc]/15" />
          <div className="flex items-center justify-between gap-4">
            <span className="text-base font-medium" style={{ fontFamily: SERIF }}>
              Tổng thanh toán
            </span>
            <span className="text-3xl font-medium tracking-[-0.03em] text-[#ff5c39]" style={{ fontFamily: SERIF }}>
              {formatCurrency(product.sell_price)}
            </span>
          </div>
        </div>

        <div className="mt-6 grid gap-2">
          {[
            { icon: Check, text: getStockStatusLabel(product.stock_status) },
            { icon: Zap, text: product.stock_status === "CONTACT"
              ? "Thanh toán trước, admin chuẩn bị và giao sau"
              : product.fulfillment_type === "API" ? "Giao tự động sau thanh toán" : "Shop trực tiếp xử lý" },
            { icon: Shield, text: product.warranty_policy ?? "Bảo hành theo chính sách shop" },
          ].map(({ icon: Icon, text }) => (
            <div className="flex items-start gap-2 rounded-2xl bg-[#f4ecdc]/10 p-3 text-sm leading-5 text-[#f4ecdc]/78" key={text}>
              <Icon className="mt-0.5 shrink-0 text-[#ff5c39]" size={14} />
              {text}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
