import "server-only";

import { getOrderByCode } from "@/lib/db/orders";
import { getTelegramOrderForUser } from "@/lib/db/telegram";
import { parseDeliveryContent, type DeliveryFields } from "@/lib/delivery-content";
import { escapeTelegramHtml, truncateTelegramMultiline } from "./formatting";
import { truncateTelegramText } from "./messages";
import { TELEGRAM_DELIVERY_ICONS } from "./icons";

export type TelegramDeliveryResult =
  | { state: "NOT_FOUND" }
  | { state: "NOT_DELIVERED" }
  | { state: "DELIVERED"; text: string; fields: DeliveryFields; additionalTexts?: string[] };

export type TelegramDeliveryDependencies = {
  getOwnedOrder: typeof getTelegramOrderForUser;
  getOrder: typeof getOrderByCode;
};

const defaultDependencies: TelegramDeliveryDependencies = {
  getOwnedOrder: getTelegramOrderForUser,
  getOrder: getOrderByCode,
};

function safeLine(value: string | null | undefined, max = 1200) {
  const clean = value?.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim();
  return clean ? truncateTelegramText(clean, max) : null;
}

function escapeBounded(value: string, maxLength: number) {
  let output = "";
  for (const character of value) {
    const escaped = escapeTelegramHtml(character);
    if (output.length + escaped.length > maxLength - 3) return `${output}...`;
    output += escaped;
  }
  return output;
}

function deliveryContent(data: Record<string, unknown> | null) {
  if (!data) return null;
  return typeof data.content === "string" ? data.content : null;
}

export function formatTelegramDeliveryFields(fields: DeliveryFields) {
  const blocks: string[] = [];
  const appendBlock = (block: string) => {
    const nextLength = blocks.join("\n\n").length + (blocks.length ? 2 : 0) + block.length;
    if (nextLength <= 3500) blocks.push(block);
  };
  const addCode = (label: string, value: string | null | undefined, max = 512) => {
    const safe = safeLine(value, max);
    if (safe) appendBlock(`${label}\n<pre>${escapeBounded(safe, 850)}</pre>`);
  };

  addCode(`${TELEGRAM_DELIVERY_ICONS.account} <b>Tài khoản</b>`, fields.account);
  addCode(`${TELEGRAM_DELIVERY_ICONS.password} <b>Mật khẩu</b>`, fields.password);
  addCode(`${TELEGRAM_DELIVERY_ICONS.twoFactor} <b>Mã 2FA</b>`, fields.twoFactor);

  const hasSeparatedCredentials = Boolean(
    fields.account.trim() || fields.password.trim() || fields.twoFactor.trim(),
  );
  if (fields.txt.trim() && !hasSeparatedCredentials) {
    const txt = truncateTelegramMultiline(fields.txt, 900);
    appendBlock(`${TELEGRAM_DELIVERY_ICONS.text} <b>TXT</b>\n<pre>${escapeBounded(txt, 1400)}</pre>`);
  }
  for (const [index, link] of fields.links.slice(0, 3).entries()) {
    addCode(fields.links.length > 1 ? `${TELEGRAM_DELIVERY_ICONS.link} <b>Liên kết ${index + 1}</b>` : `${TELEGRAM_DELIVERY_ICONS.link} <b>Liên kết</b>`, link, 700);
  }
  if (fields.note.trim()) {
    const note = truncateTelegramMultiline(fields.note, 650);
    appendBlock(`${TELEGRAM_DELIVERY_ICONS.note} <b>Ghi chú</b>\n${escapeBounded(note, 950)}`);
  }
  if (blocks.length === 0) {
    const raw = truncateTelegramMultiline(fields.raw, 1800);
    appendBlock(`${TELEGRAM_DELIVERY_ICONS.content} <b>Nội dung</b>\n<pre>${escapeBounded(raw, 3000)}</pre>`);
  }
  return blocks.join("\n\n");
}

export function formatTelegramDeliveryContent(content: string) {
  return formatTelegramDeliveryFields(parseDeliveryContent(content));
}

function formatBulkDeliveryText(content: string) {
  const parts: string[] = [];
  let escaped = "";
  for (const character of content) {
    const next = escapeTelegramHtml(character);
    if (escaped.length + next.length > 3200) {
      parts.push(`<pre>${escaped}</pre>`);
      escaped = "";
    }
    escaped += next;
  }
  if (escaped) parts.push(`<pre>${escaped}</pre>`);
  return parts;
}

export async function getTelegramDeliveryForUser(input: {
  orderCode: string;
  telegramUserId: number;
}, overrides: Partial<TelegramDeliveryDependencies> = {}): Promise<TelegramDeliveryResult> {
  const dependencies = { ...defaultDependencies, ...overrides };
  const ownedOrder = await dependencies.getOwnedOrder(input.orderCode, input.telegramUserId);
  if (!ownedOrder) return { state: "NOT_FOUND" };
  if (ownedOrder.status !== "DA_GIAO_HANG") return { state: "NOT_DELIVERED" };

  const order = await dependencies.getOrder(ownedOrder.order_code, true);
  if (!order || order.id !== ownedOrder.id || order.status !== "DA_GIAO_HANG") {
    return { state: "NOT_DELIVERED" };
  }

  const content = deliveryContent(order.delivery_data);
  if (!content?.trim()) return { state: "NOT_DELIVERED" };
  const fields = parseDeliveryContent(content);
  const bundled = order.delivery_data?.items;
  const quantity = order.quantity ?? 1;
  const unitContents = Array.isArray(bundled) ? bundled.map((item: unknown) => {
    if (!item || typeof item !== "object") return null;
    return typeof (item as { content?: unknown }).content === "string" ? (item as { content: string }).content : null;
  }).filter((item): item is string => Boolean(item)) : [];
  if (quantity > 1 && unitContents.length === quantity) {
    const texts = unitContents.map(formatTelegramDeliveryContent);
    return { state: "DELIVERED", fields, text: texts[0], additionalTexts: texts.slice(1) };
  }
  if (quantity > 1) {
    // Manual/provider bundles may use arbitrary layouts. Preserve every line
    // rather than parsing them as one account and overwriting earlier fields.
    const texts = formatBulkDeliveryText(content);
    return { state: "DELIVERED", fields, text: texts[0], additionalTexts: texts.slice(1) };
  }
  return { state: "DELIVERED", fields, text: formatTelegramDeliveryFields(fields) };
}
