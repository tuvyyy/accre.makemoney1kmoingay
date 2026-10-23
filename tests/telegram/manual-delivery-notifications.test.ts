import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), session: vi.fn(), transaction: vi.fn(), after: vi.fn(), notify: vi.fn(),
  release: vi.fn(), record: vi.fn(), encrypt: vi.fn(), order: {} as Record<string, unknown>, sequence: [] as string[],
}));
vi.mock("next/server", async (original) => ({ ...await original<typeof import("next/server")>(), after: mocks.after }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mocks.session }));
vi.mock("@/lib/database", () => ({ withTransaction: mocks.transaction, withDatabaseReadRetry: vi.fn() }));
vi.mock("@/lib/db/orders", () => ({ getOrderByCode: vi.fn() }));
vi.mock("@/lib/security/audit", () => ({ writeAuditLog: vi.fn() }));
vi.mock("@/lib/security/crypto", () => ({ encryptDeliveryData: mocks.encrypt }));
vi.mock("@/lib/services/order-inventory-reservation", () => ({ releaseLocalInventoryForOrder: mocks.release }));
vi.mock("@/lib/services/order-fulfillment-records", () => ({ createOriginalFulfillmentRecord: mocks.record }));
vi.mock("@/lib/telegram/notifications", () => ({ processTelegramNotificationBatch: mocks.notify }));
import { PUT } from "@/app/api/admin/orders/[code]/delivery/route";

const code = "DH20261017055434THG8";
const route = { params: Promise.resolve({ code }) };
const request = () => new Request(`https://example.com/api/admin/orders/${code}/delivery`, {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "done" }),
});

describe("manual delivery notification dispatch", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.sequence = [];
    mocks.auth.mockResolvedValue(null);
    mocks.session.mockResolvedValue({ adminId: "admin" });
    mocks.order = { id: "order", order_code: code, fulfillment_type: "MANUAL", status: "CHO_XU_LY_THU_CONG", payment_status: "PAID" };
    mocks.encrypt.mockReturnValue({ ciphertext: Buffer.from("x"), iv: Buffer.alloc(12), authTag: Buffer.alloc(16), keyVersion: 1 });
    mocks.transaction.mockImplementation(async (work) => {
      const tx = Object.assign(vi.fn().mockResolvedValueOnce([mocks.order]).mockResolvedValue([]), { json: (x: unknown) => x });
      await work(tx);
      mocks.sequence.push("commit");
    });
    mocks.after.mockImplementation(() => { mocks.sequence.push("scheduled"); });
    mocks.notify.mockResolvedValue({ claimed: 1, sent: 1 });
  });

  it("commits delivery before scheduling a notification scoped to this order", async () => {
    expect((await PUT(request(), route)).status).toBe(200);
    expect(mocks.sequence).toEqual(["commit", "scheduled"]);
    expect(mocks.notify).not.toHaveBeenCalled();
    await mocks.after.mock.calls[0][0]();
    expect(mocks.notify).toHaveBeenCalledExactlyOnceWith(25, {}, code);
  });

  it("never schedules delivery when the transaction fails", async () => {
    mocks.transaction.mockRejectedValue(new Error("ORDER_NOT_PAID"));
    expect((await PUT(request(), route)).status).toBe(409);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("checks the existing notification on duplicate delivery without overwriting delivery", async () => {
    mocks.order.status = "DA_GIAO_HANG";
    expect((await PUT(request(), route)).status).toBe(200);
    expect(mocks.encrypt).not.toHaveBeenCalled();
    await mocks.after.mock.calls[0][0]();
    expect(mocks.notify).toHaveBeenCalledWith(25, {}, code);
  });

  it("keeps committed delivery successful when Telegram is temporarily unavailable", async () => {
    mocks.notify.mockRejectedValue(new Error("Telegram unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await PUT(request(), route);
    await expect(mocks.after.mock.calls[0][0]()).resolves.toBeUndefined();
    expect(response.status).toBe(200);
    log.mockRestore();
  });
});
