import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { AccReWordmark } from "@/components/brand/AccReLogo";
import { CustomerLogoutButton } from "@/components/shop/CustomerLogoutButton";
import { VintageAccountShell } from "./VintageAccountShell";

export function AccountSupportShell({ children, active, name, email, theme = "vintage" }: {
  children: React.ReactNode;
  active: "orders" | "support";
  name: string | null;
  email: string | null;
  theme?: "classic" | "vintage";
}) {
  if (theme === "vintage") return <VintageAccountShell active={active} email={email} name={name}>{children}</VintageAccountShell>;
  return (
    <main className="min-h-screen bg-[#0a0f1c] px-4 py-8 text-[#f4ecdc] sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <Link href="/"><AccReWordmark className="text-2xl" tone="light" /></Link>
          <CustomerLogoutButton />
        </header>
        <section className="py-7">
          <Link className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white" href="/">
            <ArrowLeft size={16} />Quay lại cửa hàng
          </Link>
          <div className="mt-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#ff7457]">Tài khoản</p>
            <h1 className="mt-1 text-3xl font-bold">{name || "Tài khoản của tôi"}</h1>
            <p className="mt-1 text-sm text-white/50">{email ?? ""}</p>
          </div>
          <nav className="mt-6 flex gap-2 border-b border-white/10">
            <Link className={`border-b-2 px-3 py-3 text-sm font-bold ${active === "orders" ? "border-[#ff5c39] text-white" : "border-transparent text-white/50"}`} href="/account">Đơn hàng</Link>
            <Link className={`border-b-2 px-3 py-3 text-sm font-bold ${active === "support" ? "border-[#ff5c39] text-white" : "border-transparent text-white/50"}`} href="/account/support">Hỗ trợ & Bảo hành</Link>
          </nav>
        </section>
        {children}
      </div>
    </main>
  );
}
