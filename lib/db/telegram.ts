import "server-only";
import { database, withTransaction } from "@/lib/database";

export type TelegramCheckoutStatus =
  | "PENDING"
  | "PROCESSING"
  | "ORDER_CREATED"
  | "FAILED"
  | "CANCELLED";

export type TelegramCheckout = {
  id: string;
  telegram_user_id: string;
  chat_id: string;
  telegram_username: string | null;
  shop_product_id: string;
  status: TelegramCheckoutStatus;
  order_id: string | null;
  order_code: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
};

export type TelegramOrderView = {
  id: string;
  order_code: string;
  product_name: string;
  sell_price: number;
  payment_status: string | null;
  status: string;
  payos_checkout_url: string | null;
  payos_qr_code?: string | null;
  payos_bank_code?: string | null;
  payos_account_number?: string | null;
  payos_account_name?: string | null;
  payos_description?: string | null;
  payment_expires_at?: string | null;
  paid_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
};

type TelegramOrderRow = Omit<TelegramOrderView, "sell_price"> & {
  sell_price: number | string;
};

export type TelegramCheckoutClaim =
  | { state: "CLAIMED"; checkout: TelegramCheckout }
  | { state: "EXISTING"; checkout: TelegramCheckout }
  | { state: "PROCESSING"; checkout: TelegramCheckout }
  | { state: "INVALID"; checkout: TelegramCheckout | null };

function mapOrder(row: TelegramOrderRow): TelegramOrderView {
  return { ...row, sell_price: Number(row.sell_price) };
}

function safeUsername(value: string | undefined) {
  const username = value?.trim().slice(0, 64);
  return username || null;
}

export function telegramCheckoutMarker(checkoutId: string) {
  return `Telegram checkout ${checkoutId}`;
}

export async function createOrReuseTelegramCheckout(input: {
  telegramUserId: number;
  chatId: number;
  telegramUsername?: string;
  shopProductId: string;
}) {
  return withTransaction(async (tx) => {
    await tx`
      update private.telegram_checkouts
      set status = 'CANCELLED'
      where telegram_user_id = ${input.telegramUserId}
        and shop_product_id = ${input.shopProductId}
        and status in ('PENDING', 'PROCESSING')
        and expires_at <= now()
    `;

    const [checkout] = await tx<TelegramCheckout[]>`
      insert into private.telegram_checkouts (
        telegram_user_id, chat_id, telegram_username, shop_product_id
      ) values (
        ${input.telegramUserId}, ${input.chatId}, ${safeUsername(input.telegramUsername)}, ${input.shopProductId}
      )
      on conflict (telegram_user_id, shop_product_id)
        where status in ('PENDING', 'PROCESSING')
      do update set
        chat_id = excluded.chat_id,
        telegram_username = excluded.telegram_username,
        expires_at = greatest(private.telegram_checkouts.expires_at, now() + interval '30 minutes')
      returning *
    `;
    return checkout;
  });
}

export async function claimTelegramCheckout(
  checkoutId: string,
  telegramUserId: number,
): Promise<TelegramCheckoutClaim> {
  const sql = database();
  const [claimed] = await sql<TelegramCheckout[]>`
    update private.telegram_checkouts
    set status = 'PROCESSING'
    where id = ${checkoutId}
      and telegram_user_id = ${telegramUserId}
      and status = 'PENDING'
      and expires_at > now()
    returning *
  `;
  if (claimed) return { state: "CLAIMED", checkout: claimed };

  const [checkout] = await sql<TelegramCheckout[]>`
    select * from private.telegram_checkouts
    where id = ${checkoutId} and telegram_user_id = ${telegramUserId}
    limit 1
  `;
  if (!checkout) return { state: "INVALID", checkout: null };
  if (checkout.status === "ORDER_CREATED" && checkout.order_code) {
    return { state: "EXISTING", checkout };
  }
  if (checkout.status === "PROCESSING") return { state: "PROCESSING", checkout };
  return { state: "INVALID", checkout };
}

export async function failTelegramCheckout(checkoutId: string, telegramUserId: number) {
  await database()`
    update private.telegram_checkouts
    set status = 'FAILED'
    where id = ${checkoutId} and telegram_user_id = ${telegramUserId} and status = 'PROCESSING'
  `;
}

export async function completeTelegramCheckout(input: {
  checkoutId: string;
  telegramUserId: number;
  orderId: string;
  orderCode: string;
}) {
  return withTransaction(async (tx) => {
    const [checkout] = await tx<TelegramCheckout[]>`
      select * from private.telegram_checkouts
      where id = ${input.checkoutId} and telegram_user_id = ${input.telegramUserId}
      for update
    `;
    if (!checkout || !["PROCESSING", "ORDER_CREATED"].includes(checkout.status)) {
      throw new Error("Telegram checkout is not available for completion");
    }

    await tx`
      insert into private.telegram_order_links (
        checkout_id, order_id, order_code, telegram_user_id, chat_id, telegram_username
      ) values (
        ${checkout.id}, ${input.orderId}, ${input.orderCode}, ${input.telegramUserId},
        ${checkout.chat_id}, ${checkout.telegram_username}
      )
      on conflict (checkout_id) do nothing
    `;
    const [updated] = await tx<TelegramCheckout[]>`
      update private.telegram_checkouts
      set status = 'ORDER_CREATED', order_id = ${input.orderId}, order_code = ${input.orderCode}
      where id = ${checkout.id}
      returning *
    `;
    return updated;
  });
}

export async function recoverTelegramCheckoutOrder(
  checkoutId: string,
  telegramUserId: number,
) {
  const sql = database();
  const [linked] = await sql<{ order_id: string; order_code: string }[]>`
    select order_id, order_code from private.telegram_order_links
    where checkout_id = ${checkoutId} and telegram_user_id = ${telegramUserId}
    limit 1
  `;
  if (linked) return linked;

  const [order] = await sql<{ id: string; order_code: string }[]>`
    select id, order_code from private.orders
    where customer_contact = ${`telegram:${telegramUserId}`}
      and customer_note = ${telegramCheckoutMarker(checkoutId)}
    order by created_at desc
    limit 1
  `;
  if (!order) return null;

  await completeTelegramCheckout({
    checkoutId,
    telegramUserId,
    orderId: order.id,
    orderCode: order.order_code,
  });
  return { order_id: order.id, order_code: order.order_code };
}

export async function getTelegramOrderForUser(orderCode: string, telegramUserId: number) {
  const [row] = await database()<TelegramOrderRow[]>`
    select o.id, o.order_code, o.product_name, o.sell_price, o.payment_status,
      o.status, o.payos_checkout_url, o.payos_qr_code, o.payos_bank_code,
      o.payos_account_number, o.payos_account_name, o.payos_description,
      o.payment_expires_at,
      o.paid_at, o.delivered_at, o.created_at, o.updated_at
    from private.telegram_order_links link
    join private.orders o on o.id = link.order_id
    where link.order_code = ${orderCode} and link.telegram_user_id = ${telegramUserId}
    limit 1
  `;
  return row ? mapOrder(row) : null;
}

export async function getTelegramOrdersForUser(telegramUserId: number, limit = 10) {
  const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)));
  const rows = await database()<TelegramOrderRow[]>`
    select o.id, o.order_code, o.product_name, o.sell_price, o.payment_status,
      o.status, o.payos_checkout_url, o.payos_qr_code, o.payos_bank_code,
      o.payos_account_number, o.payos_account_name, o.payos_description,
      o.payment_expires_at,
      o.paid_at, o.delivered_at, o.created_at, o.updated_at
    from private.telegram_order_links link
    join private.orders o on o.id = link.order_id
    where link.telegram_user_id = ${telegramUserId}
    order by link.created_at desc
    limit ${safeLimit}
  `;
  return rows.map(mapOrder);
}
