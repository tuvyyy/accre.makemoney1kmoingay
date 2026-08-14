import "server-only";
import type { InlineKeyboardMarkup, TelegramApiResponse, TelegramMessage } from "./types";

type TelegramMessageOptions = {
  replyMarkup?: InlineKeyboardMarkup;
};

export class TelegramApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly telegramCode: number | null,
    readonly telegramDescription: string | null,
  ) {
    super(message);
    this.name = "TelegramApiError";
  }
}

function telegramToken() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  return token;
}

export async function telegramRequest<T>(
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(
    `https://api.telegram.org/bot${telegramToken()}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  );

  let payload: TelegramApiResponse<T> | null = null;
  try {
    payload = await response.json() as TelegramApiResponse<T>;
  } catch {
    // The status below still gives operators useful context without exposing the request URL/token.
  }

  if (!response.ok || !payload?.ok || payload.result === undefined) {
    const status = response.status ? `HTTP ${response.status}` : "unknown status";
    const code = payload?.error_code ? `, Telegram ${payload.error_code}` : "";
    const detail = payload?.description ? `: ${payload.description}` : "";
    throw new TelegramApiError(
      `Telegram ${method} failed (${status}${code})${detail}`,
      response.status,
      payload?.error_code ?? null,
      payload?.description ?? null,
    );
  }

  return payload.result;
}

export function sendTelegramMessage(
  chatId: number,
  text: string,
  options: TelegramMessageOptions = {},
) {
  return telegramRequest<TelegramMessage>("sendMessage", {
    chat_id: chatId,
    text,
    ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
  });
}

export function editTelegramMessage(
  chatId: number,
  messageId: number,
  text: string,
  options: TelegramMessageOptions = {},
) {
  return telegramRequest<TelegramMessage>("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
  });
}

export function answerCallbackQuery(callbackQueryId: string, text?: string) {
  return telegramRequest<true>("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}
