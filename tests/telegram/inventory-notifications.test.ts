import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), session: vi.fn(), importInventory: vi.fn(), getPage: vi.fn(),
  after: vi.fn(), product: vi.fn(), processEvent: vi.fn(),
}));
vi.mock("next/server", async (original) => ({ ...await original<typeof import("next/server")>(), after: mocks.after }));
vi.mock("@/lib/api-auth", () => ({ requireAdminApi: mocks.auth }));
vi.mock("@/lib/auth/session", () => ({ getAdminSession: mocks.session }));
vi.mock("@/lib/services/product-inventory-service", () => ({
  importProductInventory: mocks.importInventory, getProductInventoryPage: mocks.getPage,
}));
vi.mock("@/lib/db/telegram-notifications", () => ({ getTelegramNotificationProduct: mocks.product }));
vi.mock("@/lib/telegram/notifications", () => ({ processTelegramNotificationEvent: mocks.processEvent }));

import { POST } from "@/app/api/admin/products/[id]/inventory/route";

const PRODUCT_ID = "c5b8840b-5753-434c-b179-3db0182d86e3";
const EVENT_ID = "d17d77df-9c15-4652-9cd8-1d60e730b95e";
function request() {
  return new Request(`https://example.com/api/admin/products/${PRODUCT_ID}/inventory`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: "demo@example.com|example-password" }),
  });
}
const context = { params: Promise.resolve({ id: PRODUCT_ID }) };

describe("inventory import Telegram notification", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue(null);
    mocks.session.mockResolvedValue(null);
    mocks.importInventory.mockResolvedValue({ imported: 10, errors: [] });
    mocks.product.mockResolvedValue({ latest_stock_event_id: EVENT_ID });
    mocks.processEvent.mockResolvedValue({ claimed: 1, sent: 1 });
  });

  it("returns the committed import before sending only its latest stock event", async () => {
    const response = await POST(request(), context);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ data: { imported: 10 } });
    expect(mocks.processEvent).not.toHaveBeenCalled();
    expect(mocks.after).toHaveBeenCalledOnce();
    await mocks.after.mock.calls[0][0]();
    expect(mocks.product).toHaveBeenCalledWith(PRODUCT_ID);
    expect(mocks.processEvent).toHaveBeenCalledExactlyOnceWith(EVENT_ID, 25);
  });

  it("does not queue a send for rejected imports or failed authorization", async () => {
    mocks.auth.mockResolvedValue(new Response(null, { status: 401 }));
    expect((await POST(request(), context)).status).toBe(401);
    expect(mocks.importInventory).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("does not notify when no valid accounts were imported", async () => {
    mocks.importInventory.mockResolvedValue({ imported: 0, errors: [{ line: 1, message: "Invalid" }] });
    expect((await POST(request(), context)).status).toBe(400);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("does not notify when the inventory transaction fails", async () => {
    mocks.importInventory.mockRejectedValue(new Error("IMPORT_FAILED"));
    expect((await POST(request(), context)).status).toBe(500);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("does not dispatch for a product hidden from Telegram", async () => {
    mocks.product.mockResolvedValue(null);
    await POST(request(), context);
    await mocks.after.mock.calls[0][0]();
    expect(mocks.processEvent).not.toHaveBeenCalled();
  });

  it("preserves a successful import when notification dispatch fails", async () => {
    mocks.processEvent.mockRejectedValue(new Error("Telegram temporarily unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(request(), context);
    await expect(mocks.after.mock.calls[0][0]()).resolves.toBeUndefined();
    expect(response.status).toBe(201);
    log.mockRestore();
  });
});
