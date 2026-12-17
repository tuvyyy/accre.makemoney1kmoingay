import "server-only";
import { cache } from "react";
import { fallbackProducts, fallbackSettings } from "@/lib/constants";
import { database, hasDatabaseConfig, withDatabaseReadRetry, withTransaction } from "@/lib/database";
import { generateOrderCode } from "@/lib/order";
import { ORDER_PAYMENT_HOLD_TTL_SECONDS } from "@/lib/order-expiration-policy";
import { decryptDeliveryData, hashToken, randomToken } from "@/lib/security/crypto";
import { maskContact } from "@/lib/utils";
import type { CreateOrderInput } from "@/lib/validations/order";
import type { AdminCustomer, AppSettings, Order, PaymentSettings, Product, PublicOrder, Setting, TrackingContext } from "@/types";
import { hasCustomerApprovalSchema } from "@/lib/auth/customer-approval-schema";
import { writeAuditLog } from "@/lib/security/audit";
import { writeActivityEvent } from "@/lib/tracking/events";
import {
  linkVoucherReservation,
  reserveVoucherInTransaction,
  voucherIdentityHash,
  VoucherOrderError,
} from "@/lib/services/voucher-service";
import { reserveLocalInventoryForOrder } from "@/lib/services/order-inventory-reservation";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";
import { validOrderQuantity } from "@/lib/order-quantity";

type PublicShopProductRow = {
  id: string; name: string; slug: string; description: string | null;
  sell_price: number | string; compare_at_price: number | string | null; image_url: string | null; category: string | null;
  stock_status: string | null; support_level: string | null;
  stock_quantity?: number | string | null; stock_known?: boolean;
  sold_count?: number | string | null;
  warranty_policy: string | null; warranty_terms?: Product["warranty_terms"]; is_active: boolean;
  show_on_web: boolean; show_on_telegram: boolean;
  checkout_input_mode?: string;
  is_featured: boolean;
  max_purchase_quantity?: number;
  created_at: string; updated_at: string;
};

type EncryptedOrderRow = Order & {
  delivery_ciphertext?: Buffer | null;
  delivery_iv?: Buffer | null;
  delivery_auth_tag?: Buffer | null;
  delivery_key_version?: number | null;
};

function toNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolveCheckoutInputMode(value: unknown, productName: string) {
  if (value === "EMAIL") return "EMAIL" as const;
  if (value === "NONE") return "NONE" as const;

  // Keep existing Gemini upgrades safe until migration 051 has been applied.
  // Once the column exists, the explicit admin selection always wins.
  return productName.toLocaleLowerCase("vi").includes("gemini")
    ? "EMAIL" as const
    : "NONE" as const;
}

function logDbFallback(context: string, error: unknown) {
  if (process.env.NODE_ENV === "development") console.warn(`[db fallback] ${context}`, error instanceof Error ? error.message : error);
}

function normalizePublicProduct(row: PublicShopProductRow): Product {
  return {
    id: row.id, name: row.name, slug: row.slug, description: row.description,
    sell_price: toNumber(row.sell_price),
    compare_at_price: row.compare_at_price == null ? null : toNumber(row.compare_at_price),
    image_url: row.image_url, category: row.category,
    stock_status: row.stock_status ?? "AVAILABLE", support_level: row.support_level,
    stock_quantity: row.stock_quantity == null ? null : toNumber(row.stock_quantity),
    stock_known: row.stock_known === true,
    sold_count: row.sold_count == null ? null : toNumber(row.sold_count),
    warranty_policy: row.warranty_policy, warranty_terms: row.warranty_terms, is_active: row.is_active,
    show_on_web: row.show_on_web, show_on_telegram: row.show_on_telegram,
    checkout_input_mode: resolveCheckoutInputMode(row.checkout_input_mode, row.name),
    is_featured: row.is_featured,
    max_purchase_quantity: row.max_purchase_quantity ?? 10,
    created_at: row.created_at, updated_at: row.updated_at,
  } as Product;
}

function normalizeOrder(row: EncryptedOrderRow, decryptDelivery = false): Order {
  const safeRow = { ...row };
  delete safeRow.delivery_ciphertext;
  delete safeRow.delivery_iv;
  delete safeRow.delivery_auth_tag;
  delete safeRow.delivery_key_version;
  let deliveryData: Record<string, unknown> | null = null;
  if (decryptDelivery && row.delivery_ciphertext && row.delivery_iv && row.delivery_auth_tag && row.delivery_key_version) {
    deliveryData = decryptDeliveryData({
      ciphertext: row.delivery_ciphertext,
      iv: row.delivery_iv,
      authTag: row.delivery_auth_tag,
      keyVersion: row.delivery_key_version,
    });
  }
  return {
    ...safeRow,
    list_price_snapshot: toNumber(row.list_price_snapshot ?? row.sell_price),
    discount_amount: toNumber(row.discount_amount),
    sell_price: toNumber(row.sell_price), cost_price: toNumber(row.cost_price), profit: toNumber(row.profit),
    paid_amount: row.paid_amount == null ? null : toNumber(row.paid_amount),
    payos_order_code: row.payos_order_code == null ? null : toNumber(row.payos_order_code),
    delivery_data: deliveryData,
    payment_raw: null,
    api_result: null,
  };
}

export function toPublicProductResponse(product: Product) {
  return {
    id: product.id, name: product.name, slug: product.slug, description: product.description,
    sell_price: product.sell_price, compare_at_price: product.compare_at_price ?? null,
    image_url: product.image_url, category: product.category,
    stock_status: product.stock_status, support_level: product.support_level,
    stock_quantity: product.stock_known ? product.stock_quantity ?? null : null,
    stock_known: product.stock_known === true,
    sold_count: product.sold_count ?? null,
    warranty_policy: product.warranty_policy, warranty_terms: product.warranty_terms, is_active: product.is_active,
    checkout_input_mode: resolveCheckoutInputMode(product.checkout_input_mode, product.name),
    created_at: product.created_at, updated_at: product.updated_at,
    is_featured: product.is_featured === true,
  };
}

export function toPublicOrder(order: Order, includeDelivery = false): PublicOrder {
  const progressRaw = order.status === "DANG_XU_LY"
    && order.delivery_data?.type === "VIOTP_WAITING"
    && order.delivery_data.raw
    && typeof order.delivery_data.raw === "object"
    && !Array.isArray(order.delivery_data.raw)
      ? order.delivery_data.raw as Record<string, unknown>
      : null;
  const progressPhone = String(progressRaw?.phone_number ?? "").replace(/\D/g, "");
  const fulfillmentProgress = includeDelivery && /^0\d{9}$/.test(progressPhone)
    ? {
        type: "VIOTP_WAITING" as const,
        phone_number: progressPhone,
        country_iso: "VN" as const,
        service_name: String(progressRaw?.service_name ?? "Thuê SIM OTP"),
        message: "Dùng số này để yêu cầu OTP. Trang sẽ tự cập nhật khi mã về.",
      }
    : null;
  return {
    order_code: order.order_code,
    customer_name: order.customer_name,
    customer_contact: maskContact(order.customer_contact),
    customer_note: order.customer_note ?? null,
    product_name: order.product_name,
    quantity: order.quantity ?? 1,
    product_description: order.product_description ?? null,
    list_price: order.list_price_snapshot,
    discount_amount: order.discount_amount,
    voucher_code: order.voucher_code_snapshot,
    final_amount: order.sell_price,
    sell_price: order.sell_price,
    status: order.status,
    payment_content: order.payment_content,
    payment_provider: order.payment_provider ?? null,
    payment_status: order.payment_status ?? null,
    payos_order_code: order.payos_order_code ?? null,
    payos_checkout_url: order.payos_checkout_url ?? null,
    payos_qr_code: order.payos_qr_code ?? null,
    payment_expires_at: order.payment_expires_at ?? null,
    payment_review_required: Boolean(order.payment_review_required),
    payment_review_reason: order.payment_review_reason ?? null,
    paid_amount: order.paid_amount ?? null,
    paid_at: order.paid_at ?? null,
    delivery_data: includeDelivery && order.status === "DA_GIAO_HANG" ? order.delivery_data : null,
    fulfillment_progress: fulfillmentProgress,
    delivered_at: order.delivered_at ?? null,
    warranty_policy_snapshot: order.warranty_policy_snapshot ?? null,
    warranty_terms_snapshot: order.warranty_terms_snapshot ?? null,
    warranty_started_at: order.warranty_started_at ?? null,
    warranty_expires_at: order.warranty_expires_at ?? null,
    created_at: order.created_at,
    updated_at: order.updated_at,
  };
}

function settingsRowsToObject(rows: Setting[]): AppSettings {
  const read = <T,>(key: string, fallback: T) => (rows.find((row) => row.key === key)?.value ?? fallback) as T;
  return {
    maintenance_mode: read<boolean>("maintenance_mode", false) === true,
    maintenance_message: String(read("maintenance_message", fallbackSettings.maintenance_message)),
    allow_new_orders: read<boolean>("allow_new_orders", true) !== false,
    allow_order_lookup: read<boolean>("allow_order_lookup", true) !== false,
  };
}

const readSettingsRows = cache(() => withDatabaseReadRetry(
  (sql) => sql<Setting[]>`select * from private.settings`,
));

export type ProductSalesChannel = "WEB" | "TELEGRAM";

export function isProductVisibleOnChannel(
  product: Pick<Product, "is_active" | "show_on_web" | "show_on_telegram">,
  channel: ProductSalesChannel,
) {
  if (!product.is_active) return false;
  return channel === "WEB"
    ? product.show_on_web !== false
    : product.show_on_telegram === true;
}

async function getActiveProductsForChannel(channel: ProductSalesChannel, filter?: { slug?: string; id?: string }): Promise<Product[]> {
  if (!hasDatabaseConfig()) {
    return fallbackProducts.filter(
      (product) => isProductVisibleOnChannel(product, channel)
        && (product.fulfillment_mode === "LOCAL_INVENTORY" || !isProviderDisconnected(product.provider?.code))
        && !["HSOULZ", "QUAN_CANBOSO", "VH_CANBOSO"].includes(product.provider?.code?.toUpperCase() ?? ""),
    ).map((product) => normalizePublicProduct({
      ...toPublicProductResponse(product),
      show_on_web: product.show_on_web !== false,
      show_on_telegram: product.show_on_telegram === true,
    }));
  }
  try {
    const rows = await withDatabaseReadRetry((sql) => sql<PublicShopProductRow[]>`
      select sp.id, sp.name, sp.slug, sp.description, sp.sell_price, sp.created_at, sp.updated_at,
        case when p.code = 'VIOTP' then 1 else 10 end as max_purchase_quantity,
        nullif(to_jsonb(sp)->>'compare_at_price', '')::numeric as compare_at_price,
        coalesce(pp.raw_data->>'image_url', pp.raw_data->>'thumbnail_url') as image_url,
        coalesce(pp.raw_data->>'category_name', pp.raw_data->>'category') as category,
        exists (
          select 1 from private.settings featured
          where featured.key = 'featured_product_ids'
            and featured.value ? sp.id::text
        ) as is_featured,
        case when sp.fulfillment_mode = 'LOCAL_INVENTORY' then
          case when exists (
            select 1 from private.product_inventory_items inventory
            where inventory.shop_product_id = sp.id and inventory.status = 'AVAILABLE'
          ) then 'AVAILABLE' else 'OUT_OF_STOCK' end
          -- Known-empty or disabled supplier stock wins over provider health: an unhealthy
          -- provider must not turn a sold-out product back into a buyable one.
          when lower(coalesce(pp.raw_data->>'api_enabled', 'true')) = 'false' then 'DISABLED'
          when coalesce(
            pp.raw_data->>'stock', pp.raw_data->>'quantity',
            pp.raw_data->'stats'->>'available', pp.raw_data->>'available', ''
          ) ~ '^-?[0-9]+([.][0-9]+)?$'
            and coalesce(
              pp.raw_data->>'stock', pp.raw_data->>'quantity',
              pp.raw_data->'stats'->>'available', pp.raw_data->>'available'
            )::numeric <= 0 then 'OUT_OF_STOCK'
          when lower(coalesce(
            pp.raw_data->>'inStock', pp.raw_data->>'in_stock', pp.raw_data->>'available', ''
          )) = 'false' then 'OUT_OF_STOCK'
          when p.id is not null and (
            (p.health_status = 'FAIL' and p.circuit_open_until is null)
            or p.balance_status = 'LOW'
            or (p.circuit_open_until is not null and p.circuit_open_until > now())
          ) then 'CONTACT'
          else 'AVAILABLE' end as stock_status,
        case
          when sp.fulfillment_mode = 'LOCAL_INVENTORY' then (
            select count(*)::int from private.product_inventory_items inventory
            where inventory.shop_product_id = sp.id and inventory.status = 'AVAILABLE'
          )
          when coalesce(
            pp.raw_data->>'stock', pp.raw_data->>'quantity',
            pp.raw_data->'stats'->>'available', pp.raw_data->>'available', ''
          ) ~ '^-?[0-9]+([.][0-9]+)?$' then coalesce(
            pp.raw_data->>'stock', pp.raw_data->>'quantity',
            pp.raw_data->'stats'->>'available', pp.raw_data->>'available'
          )::numeric
          else null
        end as stock_quantity,
        case
          when sp.fulfillment_mode = 'LOCAL_INVENTORY' then true
          when coalesce(
            pp.raw_data->>'stock', pp.raw_data->>'quantity',
            pp.raw_data->'stats'->>'available', pp.raw_data->>'available', ''
          ) ~ '^-?[0-9]+([.][0-9]+)?$' then true
          when lower(coalesce(
            pp.raw_data->>'inStock', pp.raw_data->>'in_stock', pp.raw_data->>'available', ''
          )) in ('true', 'false') then true
          else false
        end as stock_known,
        (
          select coalesce(sum(o.quantity), 0)::int from private.orders o
          where o.shop_product_id = sp.id
            and o.status in ('DA_THANH_TOAN', 'DANG_XU_LY', 'DANG_GOI_API', 'CHO_XU_LY_THU_CONG', 'DA_GIAO_HANG')
        ) as sold_count,
        sp.support_level, sp.warranty_policy, sp.warranty_terms, sp.is_active,
        coalesce(
          to_jsonb(sp)->>'checkout_input_mode',
          case when lower(sp.name) like '%gemini%' then 'EMAIL' else 'NONE' end
        ) as checkout_input_mode,
        coalesce((to_jsonb(sp)->>'show_on_web')::boolean, true) as show_on_web,
        coalesce((to_jsonb(sp)->>'show_on_telegram')::boolean, false) as show_on_telegram
      from public.shop_products sp
      left join private.provider_products pp on pp.id = sp.provider_product_id
      left join private.providers p on p.id = pp.provider_id
      where sp.is_active = true
        and (${filter?.slug ?? null}::text is null or sp.slug = ${filter?.slug ?? null})
        and (${filter?.id ?? null}::uuid is null or sp.id = ${filter?.id ?? null}::uuid)
        and (
          (${channel} = 'WEB' and coalesce((to_jsonb(sp)->>'show_on_web')::boolean, true))
          or (${channel} = 'TELEGRAM' and coalesce((to_jsonb(sp)->>'show_on_telegram')::boolean, false))
        )
        and pp.id is not null
        and p.id is not null
        and (
          sp.fulfillment_mode = 'LOCAL_INVENTORY'
          or (pp.is_active = true and pp.archived_at is null
            and p.is_active = true and p.archived_at is null)
        )
        and coalesce(p.code, '') not in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO', 'API_B', 'MANUAL')
        and (sp.fulfillment_mode = 'LOCAL_INVENTORY' or coalesce(upper(p.code), '') not in ('SUMISTORE', 'HATDE', 'HATDESHOP', 'GPT_GIA_RE', 'HIT_MEOW', 'LEHAI_PREMIUM', 'BLACKHATWORLD', 'BHW', 'VIOTP', 'API_B', 'MANUAL'))
      order by sp.name
    `);
    return rows.map(normalizePublicProduct).sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
  } catch (error) {
    logDbFallback(`getActiveProductsFor${channel}`, error);
    return fallbackProducts.filter(
      (product) => isProductVisibleOnChannel(product, channel)
        && (product.fulfillment_mode === "LOCAL_INVENTORY" || !isProviderDisconnected(product.provider?.code))
        && !["HSOULZ", "QUAN_CANBOSO", "VH_CANBOSO", "API_B", "MANUAL"].includes(product.provider?.code?.toUpperCase() ?? ""),
    ).map((product) => normalizePublicProduct({
      ...toPublicProductResponse(product),
      show_on_web: product.show_on_web !== false,
      show_on_telegram: product.show_on_telegram === true,
    }));
  }
}

export function getActiveProducts() {
  return getActiveProductsForChannel("WEB");
}

export function getActiveProductsForTelegram() {
  return getActiveProductsForChannel("TELEGRAM");
}

export async function getProductBySlug(slug: string) {
  const products = await getActiveProducts();
  return products.find((product) => product.slug === slug) ?? null;
}

export async function getProductBySlugForTelegram(slug: string) {
  const products = await getActiveProductsForChannel("TELEGRAM", { slug });
  return products.find((product) => product.slug === slug) ?? null;
}

export async function getProductByIdForTelegram(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const products = await getActiveProductsForChannel("TELEGRAM", { id });
  return products.find((product) => product.id === id) ?? null;
}

export async function getSettings(): Promise<AppSettings> {
  if (!hasDatabaseConfig()) return fallbackSettings;
  try { return settingsRowsToObject(await readSettingsRows()); }
  catch (error) { logDbFallback("getSettings", error); return fallbackSettings; }
}

export async function getPaymentSettings(): Promise<PaymentSettings> {
  const fallback: PaymentSettings = {
    payment_bank_name: "",
    payment_bank_code: "",
    payment_account_number: "",
    payment_account_name: "",
    payment_qr_note: "",
    support_zalo_name: "Nguyễn Ngọc Tú Vy",
    support_zalo_phone: "",
    support_zalo_url: "",
    support_zalo_qr_image: "",
  };
  if (!hasDatabaseConfig()) return fallback;
  let rows: Setting[];
  try {
    rows = await readSettingsRows();
  } catch (error) {
    logDbFallback("getPaymentSettings", error);
    return fallback;
  }
  const read = (key: string) => String(rows.find((row) => row.key === key)?.value ?? "");
  return {
    payment_bank_name: read("payment_bank_name"),
    payment_bank_code: read("payment_bank_code"),
    payment_account_number: read("payment_account_number"),
    payment_account_name: read("payment_account_name"),
    payment_qr_note: read("payment_qr_note"),
    support_zalo_name: read("support_zalo_name") || fallback.support_zalo_name,
    support_zalo_phone: read("support_zalo_phone"),
    support_zalo_url: read("support_zalo_url"),
    support_zalo_qr_image: read("support_zalo_qr_image"),
  };
}

export async function getAdminCustomers(): Promise<AdminCustomer[]> {
  if (!hasDatabaseConfig()) return [];
  const customers = (await hasCustomerApprovalSchema())
    ? await withDatabaseReadRetry((sql) => sql<AdminCustomer[]>`
        select id, name, email, contact, approval_status, is_active,
          approved_at::text, rejected_at::text, created_at::text, updated_at::text
        from private.customers where password_hash is not null
        order by case approval_status when 'PENDING' then 0 when 'APPROVED' then 1 else 2 end, created_at desc
      `)
    : await withDatabaseReadRetry((sql) => sql<AdminCustomer[]>`
        select id, name, email, contact,
          case when is_active then 'APPROVED' else 'PENDING' end::text as approval_status,
          is_active, null::text as approved_at, null::text as rejected_at,
          created_at::text, updated_at::text
        from private.customers where password_hash is not null
        order by is_active asc, created_at desc
      `);

  try {
    const grantRows = await withDatabaseReadRetry((sql) => sql<Array<{
      id: string;
      customer_id: string;
      email: string;
      label: string | null;
      status: string;
      account_status: string;
      assigned_at: string;
      expires_at: string;
    }>>`
      select g.id, g.customer_id, a.email, a.label, g.status, a.status as account_status,
        g.assigned_at::text, g.expires_at::text
      from private.otp_access_grants g
      join otp.accounts a on a.id = g.account_id
      where g.status = 'ACTIVE'
      order by g.expires_at desc
    `);
    const grantsByCustomer = new Map<string, NonNullable<AdminCustomer["otp_grants"]>>();
    for (const row of grantRows) {
      const list = grantsByCustomer.get(row.customer_id) ?? [];
      list.push({
        id: row.id,
        email: row.email,
        label: row.label,
        status: row.status,
        account_status: row.account_status,
        assigned_at: row.assigned_at,
        expires_at: row.expires_at,
      });
      grantsByCustomer.set(row.customer_id, list);
    }
    return customers.map((customer) => ({
      ...customer,
      otp_grants: grantsByCustomer.get(customer.id) ?? [],
    }));
  } catch {
    return customers;
  }
}

async function getOrderByCode(code: string, decryptDelivery = false) {
  if (!hasDatabaseConfig()) return null;
  const [row] = await withDatabaseReadRetry((sql) => sql<EncryptedOrderRow[]>`
    select
      o.*,
      sp.description as product_description
    from private.orders o
    left join public.shop_products sp on sp.id = o.shop_product_id
    where o.order_code = ${code}
    limit 1
  `);
  return row ? normalizeOrder(row, decryptDelivery) : null;
}

export async function getPublicOrderByCode(
  code: string,
  authorization?: { customerId?: string | null; accessToken?: string | null },
  options: { requireAccess?: boolean } = {},
) {
  const order = await getOrderByCode(code, false);
  if (!order) return null;
  if (order.payment_provider === "ADMIN_MANUAL") return null;
  const ownsOrder = Boolean(authorization?.customerId && order.customer_id === authorization.customerId);
  let validToken = false;
  if (!ownsOrder && authorization?.accessToken) {
    const [token] = await database()<{ valid: boolean }[]>`
      select true as valid from private.order_access_tokens
      where order_id = ${order.id} and token_hash = ${hashToken(authorization.accessToken)}
        and revoked_at is null and expires_at > now() limit 1
    `;
    validToken = Boolean(token?.valid);
  }
  const canReadDelivery = ownsOrder || validToken;
  if (options.requireAccess && !canReadDelivery) return null;
  const authorizedOrder = canReadDelivery && ["DA_GIAO_HANG", "DANG_XU_LY"].includes(order.status)
    ? await getOrderByCode(code, true)
    : order;
  return authorizedOrder ? toPublicOrder(authorizedOrder, canReadDelivery) : null;
}

export async function getAccountOrdersForCustomer(customerId: string) {
  if (!hasDatabaseConfig()) return [];
  const rows = await database()<EncryptedOrderRow[]>`
    select
      o.*,
      sp.description as product_description
    from private.orders o
    left join public.shop_products sp on sp.id = o.shop_product_id
    where o.customer_id = ${customerId}
    order by o.created_at desc limit 100
  `;
  return rows
    .map((row) => normalizeOrder(row, ["DA_GIAO_HANG", "DANG_XU_LY"].includes(row.status)))
    .map((order) => toPublicOrder(order, true));
}

export async function getAccountOrderForCustomer(orderCode: string, customerId: string) {
  if (!hasDatabaseConfig()) return null;
  const [row] = await withDatabaseReadRetry((sql) => sql<EncryptedOrderRow[]>`
    select
      o.*,
      sp.description as product_description
    from private.orders o
    left join public.shop_products sp on sp.id = o.shop_product_id
    where o.order_code = ${orderCode} and o.customer_id = ${customerId}
    limit 1
  `);
  if (!row) return null;
  const order = normalizeOrder(row, ["DA_GIAO_HANG", "DANG_XU_LY"].includes(row.status));
  return toPublicOrder(order, true);
}

export async function createOrder(
  input: CreateOrderInput,
  customerId?: string | null,
  tracking?: TrackingContext | null,
  options: { salesChannel?: ProductSalesChannel } = {},
) {
  const quantity = input.quantity ?? 1;
  if (!validOrderQuantity(quantity)) throw new Error("INVALID_ORDER_QUANTITY");
  const settings = await getSettings();
  if (settings.maintenance_mode || !settings.allow_new_orders) throw new Error("Shop is not accepting new orders");
  return withTransaction(async (tx) => {
    const [product] = await tx<(Product & { provider_code: string | null })[]>`
      select sp.*, pp.provider_id, pp.external_product_id, pp.cost_price,
        p.code as provider_code,
        coalesce(sp.fulfillment_mode, pp.raw_data->>'fulfillment_type', 'API') as fulfillment_type,
        jsonb_build_object('id', pp.id, 'provider_id', pp.provider_id, 'external_product_id', pp.external_product_id, 'name', pp.name, 'cost_price', pp.cost_price, 'raw_data', pp.raw_data, 'is_active', pp.is_active) as provider_product
      from public.shop_products sp join private.provider_products pp on pp.id = sp.provider_product_id
      join private.providers p on p.id = pp.provider_id
      where sp.slug = ${input.product_slug} and sp.is_active = true
        and (
          (${options.salesChannel ?? "WEB"} = 'WEB' and coalesce((to_jsonb(sp)->>'show_on_web')::boolean, true))
          or (${options.salesChannel ?? "WEB"} = 'TELEGRAM' and coalesce((to_jsonb(sp)->>'show_on_telegram')::boolean, false))
        )
        and (
          (sp.fulfillment_mode = 'LOCAL_INVENTORY' and exists (
            select 1 from private.product_inventory_items inventory
            where inventory.shop_product_id = sp.id and inventory.status = 'AVAILABLE'
          ))
          or (
            pp.is_active = true and pp.archived_at is null
            and p.is_active = true and p.archived_at is null
            and lower(coalesce(pp.raw_data->>'api_enabled', 'true')) <> 'false'
            and (
              not (pp.raw_data ? 'stock')
              or (
                coalesce(pp.raw_data->>'stock', '') ~ '^-?[0-9]+([.][0-9]+)?$'
                and (pp.raw_data->>'stock')::numeric > 0
              )
            )
          )
        )
      for update of sp
    `;
    if (!product) {
      throw new Error("Sản phẩm vừa hết hàng hoặc đã ngừng bán. Vui lòng quay lại chọn sản phẩm khác.");
    }
    if (product.fulfillment_type !== "LOCAL_INVENTORY" && isProviderDisconnected(product.provider_code)) throw new Error("Sản phẩm thuộc nguồn API đã ngắt kết nối, hiện không nhận đơn mới.");
    const sourceStock = product.provider_product?.raw_data;
    const stockStats = sourceStock?.stats && typeof sourceStock.stats === "object" ? sourceStock.stats as Record<string, unknown> : null;
    const stockValue = sourceStock?.stock ?? sourceStock?.quantity ?? stockStats?.available ?? sourceStock?.available;
    const knownStock = typeof stockValue === "number" || (typeof stockValue === "string" && /^\d+(\.\d+)?$/.test(stockValue)) ? Number(stockValue) : NaN;
    if (product.fulfillment_type !== "LOCAL_INVENTORY" && typeof knownStock === "number"
      && Number.isFinite(knownStock) && knownStock < quantity) throw new Error("Số lượng vượt quá tồn kho hiện tại.");
    const checkoutInputMode = resolveCheckoutInputMode(product.checkout_input_mode, product.name);
    const submittedName = input.customer_name.trim();
    const submittedContact = input.customer_contact.trim().toLowerCase();
    if (checkoutInputMode === "EMAIL") {
      if (submittedName.length < 2 || submittedName.length > 100) {
        throw new Error("Vui lòng nhập tên người nhận.");
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submittedContact)) {
        throw new Error("Email nhận hàng chưa hợp lệ.");
      }
    }
    const orderCustomerName = submittedName || "Khách lẻ";
    const orderCustomerContact = submittedContact || "Không lưu";
    const listPrice = Math.round(toNumber(product.sell_price)) * quantity;
    if (!Number.isSafeInteger(listPrice) || listPrice < 0) {
      throw new Error("Giá sản phẩm hiện tại không hợp lệ.");
    }
    const voucherResult = input.voucher_code
      ? await reserveVoucherInTransaction(tx, {
          code: input.voucher_code,
          subtotal: listPrice,
          customerId: customerId ?? null,
          identityHash: customerId
            ? null
            : voucherIdentityHash(tracking?.visitorId ?? orderCustomerContact),
        })
      : null;
    if (voucherResult && (!voucherResult.valid || !voucherResult.voucher || !voucherResult.reservation)) {
      throw new VoucherOrderError(voucherResult.errorCode ?? "INVALID_CONFIGURATION");
    }
    const discountAmount = voucherResult?.discountAmount ?? 0;
    const finalAmount = voucherResult?.finalAmount ?? listPrice;
    if (finalAmount < 2_000) {
      throw new Error(
        voucherResult
          ? "Mã giảm giá làm giá trị thanh toán còn dưới 2.000đ nên chưa thể thanh toán qua PayOS. Vui lòng chọn sản phẩm khác hoặc bỏ mã giảm giá."
          : "Giá trị thanh toán tối thiểu qua PayOS là 2.000đ.",
      );
    }
    const voucherId = voucherResult?.voucher?.id ?? null;
    const voucherCode = voucherResult?.voucher?.code_normalized ?? null;
    const reservationId = voucherResult?.reservation?.id ?? null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const orderCode = generateOrderCode();
      try {
        const order = await tx.savepoint(async (sp) => {
          const [inserted] = tracking
            ? await sp<EncryptedOrderRow[]>`
                insert into private.orders (
                  order_code, customer_id, visitor_id, visitor_session_id,
                  customer_name, customer_contact, customer_note,
                  shop_product_id, provider_product_id, provider_id, external_product_id,
                  product_name, list_price_snapshot, discount_amount, voucher_id,
                  voucher_code_snapshot, sell_price, cost_price, warranty_policy_snapshot, warranty_terms_snapshot,
                  payment_content, payment_expires_at, status, fulfillment_type, quantity
                ) values (
                  ${orderCode}, ${customerId ?? null}, ${tracking.visitorId}, ${tracking.sessionId},
                  ${orderCustomerName}, ${orderCustomerContact}, ${input.customer_note ?? null},
                  ${product.id}, ${product.provider_product?.id ?? null}, ${product.provider_id}, ${product.external_product_id},
                  ${product.name}, ${listPrice}, ${discountAmount}, ${voucherId},
                  ${voucherCode}, ${finalAmount}, ${toNumber(product.cost_price) * quantity}, ${product.warranty_policy}, ${product.warranty_terms ? tx.json(product.warranty_terms) : null},
                  ${orderCode}, now() + (${ORDER_PAYMENT_HOLD_TTL_SECONDS} * interval '1 second'),
                  'CHO_THANH_TOAN', ${product.fulfillment_type}, ${quantity}
                ) returning *
              `
            : await sp<EncryptedOrderRow[]>`
                insert into private.orders (
                  order_code, customer_id, customer_name, customer_contact, customer_note,
                  shop_product_id, provider_product_id, provider_id, external_product_id,
                  product_name, list_price_snapshot, discount_amount, voucher_id,
                  voucher_code_snapshot, sell_price, cost_price, warranty_policy_snapshot, warranty_terms_snapshot,
                  payment_content, payment_expires_at, status, fulfillment_type, quantity
                ) values (
                  ${orderCode}, ${customerId ?? null}, ${orderCustomerName}, ${orderCustomerContact}, ${input.customer_note ?? null},
                  ${product.id}, ${product.provider_product?.id ?? null}, ${product.provider_id}, ${product.external_product_id},
                  ${product.name}, ${listPrice}, ${discountAmount}, ${voucherId},
                  ${voucherCode}, ${finalAmount}, ${toNumber(product.cost_price) * quantity}, ${product.warranty_policy}, ${product.warranty_terms ? tx.json(product.warranty_terms) : null},
                  ${orderCode}, now() + (${ORDER_PAYMENT_HOLD_TTL_SECONDS} * interval '1 second'),
                  'CHO_THANH_TOAN', ${product.fulfillment_type}, ${quantity}
                ) returning *
              `;
          return inserted;
        });
        if (product.fulfillment_type === "LOCAL_INVENTORY") {
          await reserveLocalInventoryForOrder(tx, {
            actorType: "SYSTEM",
            orderCode: order.order_code,
            orderId: order.id,
            shopProductId: product.id,
            quantity,
          });
        }
        if (reservationId) {
          const linked = await linkVoucherReservation(tx, reservationId, order.id);
          if (!linked) throw new Error("VOUCHER_RESERVATION_LINK_FAILED");
        }
        const accessToken = randomToken();
        await tx`insert into private.order_access_tokens (order_id, token_hash, expires_at) values (${order.id}, ${hashToken(accessToken)}, now() + interval '30 days')`;
        if (tracking) {
          await writeActivityEvent({
            context: { ...tracking, customerId: customerId ?? null },
            eventType: "ORDER_CREATED",
            path: `/checkout/${product.slug}`,
            shopProductId: product.id,
            orderId: order.id,
            metadata: { fulfillmentType: product.fulfillment_type, voucherCode, discountAmount },
          }, tx);
        }
        await writeAuditLog({
          eventType: "ORDER_CREATED",
          actorType: customerId ? "CUSTOMER" : "ANONYMOUS",
          actorId: customerId ?? null,
          orderId: order.id,
          outcome: "SUCCESS",
          visitorId: tracking?.visitorId ?? null,
          visitorSessionId: tracking?.sessionId ?? null,
          requestId: tracking?.requestId ?? null,
          entityType: "ORDER",
          entityId: order.id,
          metadata: {
            shopProductId: product.id,
            fulfillmentType: product.fulfillment_type,
            voucherCode,
            listPrice,
            discountAmount,
            finalAmount,
          },
          sql: tx,
        });
        return { order: normalizeOrder(order), accessToken };
      } catch (error) {
        if ((error as { code?: string }).code !== "23505" || attempt === 2) throw error;
      }
    }
    throw new Error("Could not allocate a unique order code");
  });
}
