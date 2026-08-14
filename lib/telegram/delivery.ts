import "server-only";

import { getOrderByCode } from "@/lib/db/orders";
import { getTelegramOrderForUser } from "@/lib/db/telegram";
import { parseDeliveryContent } from "@/lib/delivery-content";
import { truncateTelegramText } from "./messages";

export type TelegramDeliveryResult =
  | { state: "NOT_FOUND" }
  | { state: "NOT_DELIVERED" }
  | { state: "DELIVERED"; text: string };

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

function deliveryContent(data: Record<string, unknown> | null) {
  if (!data) return null;
  return typeof data.content === "string" ? data.content : null;
}

export function formatTelegramDeliveryContent(content: string) {
  const fields = parseDeliveryContent(content);
  const lines: string[] = [];
  const add = (label: string, value: string | null | undefined, max?: number) => {
    const safe = safeLine(value, max);
    if (safe) lines.push(`${label}: ${safe}`);
  };

  add("Tài khoản", fields.account);
  add("Mật khẩu", fields.password);
  add("Mã 2FA", fields.twoFactor);
  add("TXT", fields.txt, 1600);
  for (const [index, link] of fields.links.slice(0, 8).entries()) {
    add(fields.links.length > 1 ? `Liên kết ${index + 1}` : "Liên kết", link, 1800);
  }
  add("Ghi chú", fields.note, 1200);

  if (lines.length === 0) add("Nội dung", fields.raw, 3000);
  return lines.join("\n").slice(0, 3500);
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
  return { state: "DELIVERED", text: formatTelegramDeliveryContent(content) };
}
