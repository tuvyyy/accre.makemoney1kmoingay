import Link from "next/link";
import { AccReLogo } from "@/components/brand/AccReLogo";
import { SHOP_NAME } from "@/lib/constants";

export function ShopFooter() {
  return (
    <footer className="border-t border-slate-100 bg-white" id="contact">
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 text-sm text-slate-500 sm:grid-cols-[1.2fr_0.8fr] sm:px-6">
        <div>
          <AccReLogo markClassName="h-11 w-11 text-[1.35rem]" />
          <p className="sr-only">{SHOP_NAME}</p>
          <p className="mt-2">
            Vui lòng kiểm tra kỹ thông tin sản phẩm trước khi chuyển khoản.
          </p>
        </div>
        <div className="sm:text-right">
          <p>Liên hệ Zalo: cập nhật ở đợt sau</p>
          <Link className="mt-2 inline-block font-semibold text-ink" href="/admin">
            Admin
          </Link>
        </div>
      </div>
    </footer>
  );
}
