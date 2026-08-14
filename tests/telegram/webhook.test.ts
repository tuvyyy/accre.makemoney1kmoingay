import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handleTelegramUpdate: vi.fn(),
}));

vi.mock("@/lib/telegram/router", () => ({
  handleTelegramUpdate: mocks.handleTelegramUpdate,
}));

describe("Telegram webhook boundary", () => {
  const previousSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TELEGRAM_WEBHOOK_SECRET = "telegram-webhook-test-secret";
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
    else process.env.TELEGRAM_WEBHOOK_SECRET = previousSecret;
  });

  it("rejects an invalid webhook secret before routing", async () => {
    const { POST } = await import("@/app/api/telegram/webhook/route");
    const response = await POST(new Request("http://localhost/api/telegram/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-bot-api-secret-token": "wrong-secret",
      },
      body: JSON.stringify({ update_id: 1 }),
    }));

    expect(response.status).toBe(401);
    expect(mocks.handleTelegramUpdate).not.toHaveBeenCalled();
  });

  it("accepts and routes a valid update", async () => {
    const { POST } = await import("@/app/api/telegram/webhook/route");
    const update = { update_id: 2, message: { message_id: 1, chat: { id: 10 }, text: "/start" } };
    const response = await POST(new Request("http://localhost/api/telegram/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-bot-api-secret-token": "telegram-webhook-test-secret",
      },
      body: JSON.stringify(update),
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(mocks.handleTelegramUpdate).toHaveBeenCalledWith(update);
  });

  it("consumes malformed JSON without crashing or retrying forever", async () => {
    const { POST } = await import("@/app/api/telegram/webhook/route");
    const response = await POST(new Request("http://localhost/api/telegram/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-bot-api-secret-token": "telegram-webhook-test-secret",
      },
      body: "not-json",
    }));

    expect(response.status).toBe(200);
    expect(mocks.handleTelegramUpdate).toHaveBeenCalledWith({});
  });
});
