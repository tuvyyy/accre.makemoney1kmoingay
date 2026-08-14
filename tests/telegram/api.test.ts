import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { telegramRequest } from "@/lib/telegram/api";

describe("Telegram API client", () => {
  const previousToken = process.env.TELEGRAM_BOT_TOKEN;

  beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token-that-must-not-leak";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = previousToken;
  });

  it("uses the Telegram envelope and returns its result", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { value: 1 } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(telegramRequest<{ value: number }>("testMethod", { sample: true }))
      .resolves.toEqual({ value: 1 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("reports Telegram failures without putting the bot token in the error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      ok: false,
      error_code: 400,
      description: "Bad Request",
    }), { status: 400 })));

    let message = "";
    try {
      await telegramRequest("sendMessage", {});
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain("Telegram sendMessage failed");
    expect(message).not.toContain("test-token-that-must-not-leak");
  });
});
