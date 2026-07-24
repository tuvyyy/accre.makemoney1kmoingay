import {
  ArrowRight,
  BadgeCheck,
  Headphones,
  PackageCheck,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";
import { LinkButton } from "@/components/ui/Button";
import { formatCurrency } from "@/lib/utils";
import type { Product } from "@/types";

const categories = [
  "ChatGPT",
  "CapCut",
  "Gemini",
  "Drive",
  "YouTube",
  "Netflix",
  "Mail",
  "API",
];

function CategoryChips() {
  return (
    <div className="flex flex-wrap gap-2">
      {categories.map((category) => (
        <a
          className="rounded-full border border-white/80 bg-white/80 px-3 py-1.5 text-xs font-bold text-slate-600 shadow-sm backdrop-blur transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-emerald-200 hover:text-emerald-700 hover:shadow-md"
          href="#products"
          key={category}
        >
          {category}
        </a>
      ))}
    </div>
  );
}

export function ShopHero({ products }: { products: Product[] }) {
  const featuredProduct =
    products.find((product) => product.stock_status === "AVAILABLE") ??
    products[0] ??
    null;

  return (
    <section className="mx-auto grid max-w-[1180px] gap-6 px-4 pb-8 pt-8 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pb-10 lg:pt-12">
      <div className="flex flex-col justify-center">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-100 bg-white/80 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 shadow-sm backdrop-blur">
          <Sparkles size={14} />
          Mini shop tài nguyên số
        </div>
        <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight tracking-tight text-slate-950 sm:text-5xl">
          Tài khoản số, slot subscription và tài nguyên MMO giao nhanh
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
          Chọn gói cần mua, thanh toán theo mã đơn và theo dõi trạng thái rõ
          ràng. Phù hợp cho GPT, mail, API, thiết kế nội dung và các gói dùng
          thử.
        </p>

        <div className="mt-5">
          <CategoryChips />
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <LinkButton
            className="shadow-[0_16px_34px_rgba(16,185,129,0.22)] transition-all duration-200 ease-out hover:-translate-y-0.5"
            href="#products"
          >
            Xem sản phẩm
            <ArrowRight size={16} />
          </LinkButton>
          <LinkButton
            className="transition-all duration-200 ease-out hover:-translate-y-0.5"
            href="/order/RH20260707001"
            variant="secondary"
          >
            <Search size={16} />
            Tra cứu đơn
          </LinkButton>
        </div>

        <div className="mt-6 grid max-w-2xl gap-3 text-sm font-semibold text-slate-600 sm:grid-cols-3">
          <div className="flex items-center gap-2">
            <BadgeCheck className="text-emerald-500" size={18} />
            Tra cứu đơn rõ ràng
          </div>
          <div className="flex items-center gap-2">
            <PackageCheck className="text-cyan-500" size={18} />
            Nhận hàng sau xác nhận
          </div>
          <div className="flex items-center gap-2">
            <Headphones className="text-slate-500" size={18} />
            Hỗ trợ qua Zalo
          </div>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-[28px] border border-[#f4ecdc]/15 bg-[#0a0f1c]/90 p-5 shadow-[0_24px_80px_rgba(10,15,28,0.22)] backdrop-blur">
        <div className="absolute right-0 top-0 h-40 w-40 rounded-full bg-cyan-100/60 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-36 w-36 rounded-full bg-emerald-100/70 blur-3xl" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-[0_16px_34px_rgba(16,185,129,0.24)]">
              <Zap size={22} />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                Tài nguyên đang bán chạy
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-950">
                Deal nổi bật hôm nay
              </h2>
            </div>
          </div>

          <div className="mt-5 rounded-3xl border border-slate-100 bg-slate-50/80 p-4">
            {featuredProduct ? (
              <>
                <p className="line-clamp-2 text-lg font-bold leading-snug text-slate-950">
                  {featuredProduct.name}
                </p>
                <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">
                  {featuredProduct.description ??
                    "Gói tài nguyên số đang được shop cập nhật mô tả."}
                </p>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                      Giá từ
                    </p>
                    <p className="mt-1 text-3xl font-bold text-emerald-600">
                      {formatCurrency(featuredProduct.sell_price)}
                    </p>
                  </div>
                  <LinkButton
                    className="shrink-0 transition-all duration-200 ease-out hover:-translate-y-0.5"
                    href={`/checkout/${featuredProduct.slug}`}
                  >
                    Mua ngay
                  </LinkButton>
                </div>
              </>
            ) : (
              <p className="text-sm font-semibold text-slate-500">
                Sản phẩm đang được cập nhật.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
