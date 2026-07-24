import { Badge } from "@/components/ui/Badge";
import type { FulfillmentType } from "@/types";

export function FulfillmentBadge({ type }: { type: FulfillmentType }) {
  return <Badge tone={type === "API" ? "blue" : "gray"}>{type}</Badge>;
}
