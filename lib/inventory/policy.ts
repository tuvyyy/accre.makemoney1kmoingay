import type { InventoryItemStatus } from "@/types";

export function isInventoryItemCorrectable(status: InventoryItemStatus) {
  return status === "AVAILABLE" || status === "DISABLED";
}

export function isInventoryItemHardDeletable(status: InventoryItemStatus) {
  return status === "AVAILABLE" || status === "DISABLED";
}

export function inventoryEnableTransition(status: InventoryItemStatus, enabled: boolean) {
  if (enabled && status === "DISABLED") return "AVAILABLE" as const;
  if (!enabled && status === "AVAILABLE") return "DISABLED" as const;
  return null;
}
