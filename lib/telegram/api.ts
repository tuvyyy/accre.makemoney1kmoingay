import "server-only";
import type {
  InlineKeyboardMarkup,
  TelegramApiResponse,
  TelegramMessage,
  TelegramReplyMarkup,
} from "./types";
import { stripTelegramCustomEmoji } from "./icons";

type TelegramMessageOptions = {
  replyMarkup?: TelegramReplyMarkup;
  parseMode?: "HTML";
};

type TelegramEditMessageOptions = {
  replyMarkup?: InlineKeyboardMarkup;
  parseMode?: "HTML";
};

type TelegramPhotoOptions = TelegramMessageOptions & { filename?: string };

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

async function telegramJsonRequest<T>(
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
      signal: AbortSignal.timeout(15_000),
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

function stripCustomEmojiPayload(value: unknown): unknown {
  if (typeof value === "string") return stripTelegramCustomEmoji(value);
  if (Array.isArray(value)) return value.map(stripCustomEmojiPayload);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== "icon_custom_emoji_id")
      .map(([key, entry]) => [key, stripCustomEmojiPayload(entry)]),
  );
}

export async function telegramRequest<T>(
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  try {
    return await telegramJsonRequest<T>(method, body);
  } catch (error) {
    if (!(error instanceof TelegramApiError) || error.telegramCode !== 400) throw error;
    const fallbackBody = stripCustomEmojiPayload(body) as Record<string, unknown>;
    if (JSON.stringify(fallbackBody) === JSON.stringify(body)) throw error;
    return telegramJsonRequest<T>(method, fallbackBody);
  }
}

async function telegramMultipartRequest<T>(method: string, body: FormData): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${telegramToken()}/${method}`, {
    method: "POST", body, cache: "no-store", signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json().catch(() => null) as TelegramApiResponse<T> | null;
  if (!response.ok || !payload?.ok || payload.result === undefined) {
    throw new TelegramApiError(
      `Telegram ${method} failed (HTTP ${response.status})${payload?.description ? `: ${payload.description}` : ""}`,
      response.status, payload?.error_code ?? null, payload?.description ?? null,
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
    ...(options.parseMode ? { parse_mode: options.parseMode } : {}),
    ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
  });
}

export function sendTelegramPhoto(
  chatId: number,
  photo: Buffer,
  caption: string,
  options: TelegramPhotoOptions = {},
) {
  const body = new FormData();
  body.set("chat_id", String(chatId));
  body.set("caption", caption);
  body.set("photo", new Blob([new Uint8Array(photo)], { type: "image/png" }), options.filename ?? "payos-qr.png");
  if (options.replyMarkup) body.set("reply_markup", JSON.stringify(options.replyMarkup));
  if (options.parseMode) body.set("parse_mode", options.parseMode);
  return telegramMultipartRequest<TelegramMessage>("sendPhoto", body);
}

export function editTelegramMessageText(
  chatId: number,
  messageId: number,
  text: string,
  options: TelegramEditMessageOptions = {},
) {
  return telegramRequest<TelegramMessage>("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    ...(options.parseMode ? { parse_mode: options.parseMode } : {}),
    ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
  });
}

export function editTelegramMessageCaption(
  chatId: number,
  messageId: number,
  caption: string,
  options: TelegramEditMessageOptions = {},
) {
  return telegramRequest<TelegramMessage>("editMessageCaption", {
    chat_id: chatId,
    message_id: messageId,
    caption: caption.slice(0, 1024),
    ...(options.parseMode ? { parse_mode: options.parseMode } : {}),
    ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
  });
}

export function editTelegramMessageReplyMarkup(
  chatId: number,
  messageId: number,
  replyMarkup: InlineKeyboardMarkup,
) {
  return telegramRequest<TelegramMessage>("editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: replyMarkup,
  });
}

export const editTelegramMessage = editTelegramMessageText;

export function isTelegramMessageNotModifiedError(error: unknown) {
  return error instanceof TelegramApiError
    && error.telegramDescription?.toLowerCase().includes("message is not modified") === true;
}

export function answerCallbackQuery(callbackQueryId: string, text?: string) {
  return telegramRequest<true>("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}

type TelegramAnimationOptions = TelegramMessageOptions & { filename?: string };

export function sendTelegramAnimation(
  chatId: number,
  animation: Buffer | string,
  caption?: string,
  options: TelegramAnimationOptions = {},
) {
  if (typeof animation === "string") {
    return telegramRequest<TelegramMessage>("sendAnimation", {
      chat_id: chatId,
      animation,
      ...(caption ? { caption: caption.slice(0, 1024) } : {}),
      ...(options.parseMode ? { parse_mode: options.parseMode } : {}),
      ...(options.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
    });
  }
  const body = new FormData();
  body.set("chat_id", String(chatId));
  if (caption) body.set("caption", caption.slice(0, 1024));
  body.set("animation", new Blob([new Uint8Array(animation)], { type: "image/gif" }), options.filename ?? "banner.gif");
  if (options.replyMarkup) body.set("reply_markup", JSON.stringify(options.replyMarkup));
  if (options.parseMode) body.set("parse_mode", options.parseMode);
  return telegramMultipartRequest<TelegramMessage>("sendAnimation", body);
}

export function setMessageReaction(
  chatId: number,
  messageId: number,
  emoji: string,
  options: { isBig?: boolean } = {},
) {
  return telegramRequest<boolean>("setMessageReaction", {
    chat_id: chatId,
    message_id: messageId,
    reaction: [{ type: "emoji", emoji }],
    is_big: options.isBig ?? false,
  });
}
