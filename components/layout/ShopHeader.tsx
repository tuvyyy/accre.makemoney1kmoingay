import { Search } from "lucide-react";
import Link from "next/link";
import { AccReLogo } from "@/components/brand/AccReLogo";
import { LinkButton } from "@/components/ui/Button";

export function ShopHeader() {
  return (
    <header className="border-b border-[#1a2338] bg-[#0a0f1c] text-[#f4ecdc]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link className="flex min-w-0 items-center" href="/">
          <AccReLogo markClassName="h-11 w-11 text-[1.35rem]" tone="light" />
        </Link>
        <nav className="hidden items-center gap-5 text-sm font-semibold text-[#f4ecdc]/60 md:flex">
          <Link className="transition hover:text-[#ff5c39]" href="/#products">
            Sản phẩm
          </Link>
          <Link className="transition hover:text-[#ff5c39]" href="/order/RH20260707001">
            Tra cứu đơn
          </Link>
          <Link className="transition hover:text-[#ff5c39]" href="/#support">
            Liên hệ
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <LinkButton
            className="md:hidden"
            href="/order/RH20260707001"
            variant="ghost"
          >
            <Search size={16} />
            Tra đơn
          </LinkButton>
          <LinkButton href="/login" variant="secondary">
            Đăng nhập
          </LinkButton>
        </div>
      </div>
    </header>
  );
}
