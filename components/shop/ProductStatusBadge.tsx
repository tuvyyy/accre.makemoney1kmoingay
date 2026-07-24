import { Badge } from "@/components/ui/Badge";
import { getStockStatusLabel } from "@/lib/utils";

export function ProductStatusBadge({ status }: { status: string }) {
  const tone =
    status === "AVAILABLE"
      ? "green"
      : status === "CONTACT"
        ? "blue"
        : status === "OUT_OF_STOCK"
          ? "red"
          : "gray";

  return <Badge tone={tone}>{getStockStatusLabel(status)}</Badge>;
}
