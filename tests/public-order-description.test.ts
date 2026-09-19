import { describe, expect, it } from "vitest";
import { toPublicOrder } from "@/lib/db";
import type { Order } from "@/types";

describe("PublicOrder description check", () => {
  it("toPublicOrder includes product_description and customer_note", () => {
    const pub = toPublicOrder({
      order_code: "TEST_123",
      customer_name: "John",
      customer_contact: "0912345678",
      customer_note: "Lấy tài khoản sau 18h",
      product_name: "Drive 1TB + Gemini Pro",
      product_description: "✦ QUYỀN LỢI\n• 1TB Google Drive\n• Gemini Pro",
      sell_price: 150000,
      status: "CHO_THANH_TOAN",
      fulfillment_type: "MANUAL",
      payment_content: "TEST_123",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as Order);

    expect(pub.product_description).toBe("✦ QUYỀN LỢI\n• 1TB Google Drive\n• Gemini Pro");
    expect(pub.customer_note).toBe("Lấy tài khoản sau 18h");
  });
});

