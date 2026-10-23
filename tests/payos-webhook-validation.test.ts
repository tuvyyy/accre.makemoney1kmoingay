import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ database: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: mocks.database, withTransaction: vi.fn() }));
import { processVerifiedPayOSWebhook } from "@/lib/payments/payos-service";

describe("payOS webhook registration fixture", () => {
  it("acknowledges the signature-verified registration fixture without recording money", async () => {
    const fixture = {
      orderCode: 123, amount: 3000, description: "VQRIO123", accountNumber: "12345678",
      reference: "TF230204212323", transactionDateTime: "2023-02-04 18:25:00", currency: "VND",
      paymentLinkId: "124c33293c43417ab7879e14c8d9eb18", code: "00", desc: "Thành công",
    };
    await expect(processVerifiedPayOSWebhook(fixture, fixture)).resolves.toMatchObject({ status: "WEBHOOK_TEST" });
    expect(mocks.database).not.toHaveBeenCalled();
  });
});
