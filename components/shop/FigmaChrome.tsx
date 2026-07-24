import Link from "next/link";
import { AccReMark, AccReWordmark } from "@/components/brand/AccReLogo";

export const INK = "#0a0f1c";
export const INK2 = "#1a2338";
export const PAPER = "#f4ecdc";
export const SIG = "#ff5c39";
export const SERIF = "var(--font-store-serif)";
export const SANS = "var(--font-store-sans)";
export const MONO = "var(--font-store-mono)";
export const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E\")";

export function FigmaRail({ vintage = false }: { vintage?: boolean }) {
  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 hidden w-16 flex-col items-center justify-between border-r py-8 sm:flex ${
        vintage
          ? "border-[#9A8678]/60 bg-[#202940]"
          : "border-[#1a2338] bg-[#0a0f1c]"
      }`}
    >
      <Link className="grid h-9 w-9 place-items-center" href="/">
        <AccReMark className="h-9 w-9 text-[1.05rem]" />
      </Link>
      <div
        className="whitespace-nowrap text-[9px] uppercase tracking-[0.45em] text-[#f4ecdc]/40"
        style={{ fontFamily: MONO, transform: "rotate(-90deg)" }}
      >
        ACC RE · EST. 2024
      </div>
      <div className="flex flex-col gap-3">
        {["TG", "ZL", "FB"].map((item) => (
          <a
            className="text-[9px] text-[#f4ecdc]/35 transition hover:text-[#f4ecdc]"
            href="#support"
            key={item}
            style={{ fontFamily: MONO }}
          >
            {item}
          </a>
        ))}
      </div>
    </aside>
  );
}

export function FigmaTopActions() {
  return (
    <div className="fixed right-5 top-[18px] z-40 flex items-center gap-3 sm:right-9">
      <Link
        className="rounded-full bg-[#0a0f1c] px-4 py-2 text-[11px] uppercase tracking-[0.1em] text-[#f4ecdc]"
        href="/#products"
        style={{ fontFamily: MONO }}
      >
        Sản phẩm
      </Link>
      <Link
        className="rounded-full bg-[#ff5c39] px-5 py-2 text-xs font-bold text-white transition hover:-translate-y-0.5 hover:bg-[#ff744f]"
        href="/login"
      >
        Đăng nhập
      </Link>
    </div>
  );
}

export function FigmaBrand({ className = "" }: { className?: string }) {
  return (
    <Link className={className} href="/">
      <AccReWordmark className="text-2xl" tone="light" />
    </Link>
  );
}

export function FigmaChrome({
  children,
  actions = true,
  locked = false,
  vintage = false,
}: {
  children: React.ReactNode;
  actions?: boolean;
  locked?: boolean;
  vintage?: boolean;
}) {
  return (
    <div
      className={`${locked ? "h-screen overflow-hidden" : "min-h-screen"} ${
        vintage ? "bg-[#202940] text-[#CAAA98]" : "bg-[#0a0f1c] text-[#f4ecdc]"
      }`}
      style={{ fontFamily: SANS }}
    >
      <FigmaRail vintage={vintage} />
      {actions ? <FigmaTopActions /> : null}
      <div className={`${locked ? "h-screen overflow-hidden" : "min-h-screen"} sm:pl-16`}>
        {children}
      </div>
    </div>
  );
}
