import { cn } from "@/lib/utils";

type AccReLogoProps = {
  className?: string;
  markClassName?: string;
  showName?: boolean;
  stacked?: boolean;
  tone?: "dark" | "light";
};

export function AccReMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full border bg-[#0e1421]",
        "border-[#f3e9d6] shadow-[0_8px_28px_rgba(14,20,33,0.22)]",
        className,
      )}
    >
      <span
        className="relative -mt-0.5 text-[0.92em] font-semibold italic leading-none text-[#f3e9d6]"
        style={{ fontFamily: "var(--font-store-serif)" }}
      >
        ar
      </span>
      <span className="absolute bottom-[28%] right-[18%] h-[14%] w-[14%] rounded-full bg-[#ff5a36]" />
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
      <AccReMark className={cn("h-10 w-10 text-[1.25rem]", markClassName)} />
      {showName ? (
        <span className="min-w-0">
          <AccReWordmark tone={tone} />
          <span
            className={cn(
              "mt-1 block truncate text-[0.58rem] font-semibold uppercase tracking-[0.28em]",
              tone === "light" ? "text-[#f3e9d6]/58" : "text-[#0e1421]/58",
            )}
            style={{ fontFamily: "var(--font-store-mono)" }}
          >
            digital account shop
          </span>
        </span>
      ) : null}
    </span>
  );
}
