import { describe, expect, it, vi } from "vitest";
import type {
  TelegramNotificationDelivery,
  TelegramNotificationProduct,
} from "@/lib/db/telegram-notifications";
import { TelegramApiError } from "@/lib/telegram/api";
import {
  processTelegramNotificationBatch,
  type TelegramNotificationWorkerDependencies,
} from "@/lib/telegram/notifications";

function delivery(overrides: Partial<TelegramNotificationDelivery> = {}): TelegramNotificationDelivery {
  return {
    id: "5d16a1f8-f2ab-4b7e-a7a7-85b4509144bb",
    event_id: "28782c37-397d-4389-b4be-7b7f255c792e",
    telegram_user_id: "12345",
    chat_id: "12345",
    status: "PROCESSING",
    attempts: 1,
    event_type: "PRODUCT_BACK_IN_STOCK",
    shop_product_id: "54d69b64-c763-4aa5-942e-65f4fc9062ae",
    order_code: null,
    payload: {},
    ...overrides,
  };
}

function product(overrides: Partial<TelegramNotificationProduct> = {}): TelegramNotificationProduct {
  return {
    id: delivery().shop_product_id!,
    name: "GPT Plus",
    slug: "gpt-plus",
    sell_price: 55_000,
    stock_status: "AVAILABLE",
    ...overrides,
  };
}

function dependencies(item = delivery()): TelegramNotificationWorkerDependencies {
  return {
    claim: vi.fn(async (): Promise<TelegramNotificationDelivery[]> => [item]),
    markSent: vi.fn<TelegramNotificationWorkerDependencies["markSent"]>().mockResolvedValue(undefined),
    retry: vi.fn<TelegramNotificationWorkerDependencies["retry"]>().mockResolvedValue(undefined),
    block: vi.fn<TelegramNotificationWorkerDependencies["block"]>().mockResolvedValue(undefined),
    send: vi.fn<TelegramNotificationWorkerDependencies["send"]>().mockResolvedValue({
      message_id: 1,
      chat: { id: 12345 },
    }),
    getProduct: vi.fn<TelegramNotificationWorkerDependencies["getProduct"]>().mockResolvedValue(product()),
    getOrder: vi.fn<TelegramNotificationWorkerDependencies["getOrder"]>().mockResolvedValue(null),
  };
}

describe("Telegram Phase 3 notification worker", () => {
  it("marks a successful send as SENT", async () => {
    const deps = dependencies();
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.send).toHaveBeenCalledOnce();
    expect(deps.markSent).toHaveBeenCalledWith(delivery().id);
    expect(result.sent).toBe(1);
  });

  it("retries transient Telegram errors", async () => {
    const deps = dependencies();
    vi.mocked(deps.send).mockRejectedValue(new TelegramApiError("HTTP 500", 500, 500, "Internal Server Error"));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.retry).toHaveBeenCalledWith(delivery().id, 1, expect.stringContaining("HTTP 500"));
    expect(deps.block).not.toHaveBeenCalled();
    expect(result.retried).toBe(1);
  });

  it("marks blocked recipients permanently and does not retry", async () => {
    const deps = dependencies();
    vi.mocked(deps.send).mockRejectedValue(new TelegramApiError("blocked", 403, 403, "bot was blocked by the user"));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.block).toHaveBeenCalledWith(expect.objectContaining({ telegramUserId: "12345" }));
    expect(deps.retry).not.toHaveBeenCalled();
    expect(result.blocked).toBe(1);
  });

  it("suppresses a stale back-in-stock message", async () => {
    const deps = dependencies();
    vi.mocked(deps.getProduct).mockResolvedValue(product({ stock_status: "OUT_OF_STOCK" }));
    const result = await processTelegramNotificationBatch(10, deps);
    expect(deps.send).not.toHaveBeenCalled();
    expect(deps.markSent).toHaveBeenCalledOnce();
    expect(result.skipped).toBe(1);
  });
});
