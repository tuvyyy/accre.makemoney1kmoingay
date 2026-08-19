import "server-only";

import { getOrderByCode } from "@/lib/db/orders";
import { getTelegramOrderForUser } from "@/lib/db/telegram";
import { parseDeliveryContent, type DeliveryFields } from "@/lib/delivery-content";
import { escapeTelegramHtml, truncateTelegramMultiline } from "./formatting";
import { truncateTelegramText } from "./messages";

export type TelegramDeliveryResult =
  | { state: "NOT_FOUND" }
  | { state: "NOT_DELIVERED" }
  | { state: "DELIVERED"; text: string; fields: DeliveryFields };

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
    if (safe) appendBlock(`${label}\n<code>${escapeBounded(safe, 850)}</code>`);
  };

  addCode("👤 <b>Tài khoản</b>", fields.account);
  addCode("🔑 <b>Mật khẩu</b>", fields.password);
  addCode("🔐 <b>Mã 2FA</b>", fields.twoFactor);

  const hasSeparatedCredentials = Boolean(
    fields.account.trim() || fields.password.trim() || fields.twoFactor.trim(),
  );
  if (fields.txt.trim() && !hasSeparatedCredentials) {
    const txt = truncateTelegramMultiline(fields.txt, 900);
    appendBlock(`📄 <b>TXT</b>\n<pre>${escapeBounded(txt, 1400)}</pre>`);
  }
  for (const [index, link] of fields.links.slice(0, 3).entries()) {
    addCode(fields.links.length > 1 ? `🔗 <b>Liên kết ${index + 1}</b>` : "🔗 <b>Liên kết</b>", link, 700);
  }
  if (fields.note.trim()) {
    const note = truncateTelegramMultiline(fields.note, 650);
    appendBlock(`📝 <b>Ghi chú</b>\n${escapeBounded(note, 950)}`);
  }
  if (blocks.length === 0) {
    const raw = truncateTelegramMultiline(fields.raw, 1800);
    appendBlock(`📦 <b>Nội dung</b>\n<pre>${escapeBounded(raw, 3000)}</pre>`);
  }
  return blocks.join("\n\n");
}

export function formatTelegramDeliveryContent(content: string) {
  return formatTelegramDeliveryFields(parseDeliveryContent(content));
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
  return { state: "DELIVERED", fields, text: formatTelegramDeliveryFields(fields) };
}
