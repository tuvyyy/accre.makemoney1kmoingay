import { cn } from "@/lib/utils";
import Image from "next/image";

type AccReLogoProps = {
  className?: string;
  markClassName?: string;
  showName?: boolean;
  showTagline?: boolean;
  stacked?: boolean;
  tone?: "dark" | "light";
};

export function AccReMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#0e1421]",
        "shadow-[0_8px_28px_rgba(14,20,33,0.22)]",
        className,
      )}
    >
      <Image
        alt=""
        className="h-full w-full object-contain"
        height={96}
        src="/brand/acc-re-logo.png"
        width={96}
      />
    </span>
  );
}

export function AccReWordmark({
  className,
  tone = "dark",
}: {
  className?: string;
  tone?: "dark" | "light";
}) {
  return (
    <span
      className={cn(
        "whitespace-nowrap text-[1.55rem] font-semibold italic leading-none tracking-normal",
        tone === "light" ? "text-[#f3e9d6]" : "text-[#0e1421]",
        className,
      )}
      style={{ fontFamily: "var(--font-store-serif)" }}
    >
      acc re
    </span>
  );
}

export function AccReLogo({
  className,
  markClassName,
  showName = true,
  showTagline = false,
  stacked = false,
  tone = "dark",
}: AccReLogoProps) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-3",
        stacked && "flex-col items-start gap-2",
        className,
      )}
    >
      <AccReMark className={cn("h-10 w-10 text-[1.25rem] ring-1 ring-white/10 transition-transform duration-300 group-hover/brand:scale-105", markClassName)} />
      {showName ? (
        <span className="min-w-0">
          <AccReWordmark tone={tone} />
          {showTagline ? (
            <span
              className={cn(
                "mt-1 block truncate text-[0.58rem] font-semibold uppercase tracking-[0.28em]",
                tone === "light" ? "text-[#f3e9d6]/58" : "text-[#0e1421]/58",
              )}
              style={{ fontFamily: "var(--font-store-mono)" }}
            >
              digital account shop
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
