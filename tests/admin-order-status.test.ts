import { describe, expect, it } from "vitest";
import { getAdminOrderStatusOptions, validateAdminOrderStatusChange } from "@/lib/admin-order-status";
import type { Order } from "@/types";

function order(overrides: Partial<Order> = {}) {
  return {
    paid_amount: null,
    paid_at: null,
    payment_status: "PENDING",
    status: "CHO_THANH_TOAN",
    ...overrides,
  } as Order;
}

describe("admin order status management", () => {
  it("only allows waiting or cancellation before payment", () => {
    expect(getAdminOrderStatusOptions(order()).map((item) => item.value)).toEqual(["CHO_THANH_TOAN", "DA_HUY"]);
    expect(validateAdminOrderStatusChange(order(), "DA_GIAO_HANG", { hasDelivery: true })).toBe("ORDER_NOT_PAID");
  });

  it("offers paid workflow statuses but reserves active API state", () => {
    const paid = order({ paid_amount: 20_000, paid_at: new Date().toISOString(), payment_status: "PAID", status: "CHO_XU_LY_THU_CONG" });
    expect(getAdminOrderStatusOptions(paid).map((item) => item.value)).toContain("LOI_API");
    expect(validateAdminOrderStatusChange(paid, "DANG_GOI_API", { hasDelivery: false })).toBe("STATUS_RESERVED");
  });

  it("requires delivery content before marking a paid order delivered", () => {
    const paid = order({ paid_amount: 20_000, paid_at: new Date().toISOString(), payment_status: "PAID", status: "LOI_API" });
    expect(validateAdminOrderStatusChange(paid, "DA_GIAO_HANG", { hasDelivery: false })).toBe("DELIVERY_REQUIRED");
    expect(validateAdminOrderStatusChange(paid, "DA_GIAO_HANG", { hasDelivery: true })).toBeNull();
  });

  it("routes paid cancellation and refund through the dedicated refund workflow", () => {
    const paid = order({ paid_amount: 20_000, paid_at: new Date().toISOString(), payment_status: "PAID", status: "CHO_XU_LY_THU_CONG" });
    expect(validateAdminOrderStatusChange(paid, "DA_HUY", { hasDelivery: false })).toBe("PAID_ORDER_MUST_REFUND");
    expect(validateAdminOrderStatusChange(paid, "DA_HOAN_TIEN", { hasDelivery: false })).toBe("REFUND_MUST_USE_WORKFLOW");
    expect(getAdminOrderStatusOptions(paid).map((item) => item.value)).not.toContain("DA_HOAN_TIEN");
  });

  it("forces abnormal payments through the payment review queue", () => {
    const latePayment = order({
      paid_amount: 20_000,
      paid_at: new Date().toISOString(),
      payment_review_required: true,
      payment_status: "PAID",
      status: "DA_HUY",
    });
    expect(getAdminOrderStatusOptions(latePayment).map((item) => item.value)).toEqual(["DA_HUY"]);
    expect(validateAdminOrderStatusChange(latePayment, "DA_HOAN_TIEN", { hasDelivery: false })).toBe("PAYMENT_REVIEW_MUST_USE_QUEUE");
    expect(validateAdminOrderStatusChange(latePayment, "DA_GIAO_HANG", { hasDelivery: true })).toBe("PAYMENT_REVIEW_MUST_USE_QUEUE");
  });
});
