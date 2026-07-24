import type { Order } from "@/types";

export function countsTowardRevenue(order: Pick<Order, "payment_status" | "status">) {
  return order.status === "DA_GIAO_HANG" && order.payment_status !== "REFUNDED";
}
