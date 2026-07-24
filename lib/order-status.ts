import type { Order } from "@/types";

export function canConfirmPayment(order: Pick<Order, "status">) {
  return order.status === "CHO_THANH_TOAN";
}

export function canCreateFulfillmentJob(order: Pick<Order, "status">) {
  return order.status === "DA_THANH_TOAN" || order.status === "LOI_API";
}

export function canStartFulfillment(order: Pick<Order, "status">) {
  return order.status === "DA_THANH_TOAN" || order.status === "LOI_API";
}

export function canMarkDelivered(order: Pick<Order, "status">) {
  return order.status === "DANG_GOI_API";
}

export function canRetryFulfillment(order: Pick<Order, "status">) {
  return order.status === "LOI_API";
}

export function isTerminalNoFulfillment(order: Pick<Order, "status">) {
  return (
    order.status === "DA_GIAO_HANG" ||
    order.status === "DA_HUY" ||
    order.status === "DA_HOAN_TIEN"
  );
}
