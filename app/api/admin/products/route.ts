import { after, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminProductById, getAdminProductsPage, getAdminProductSnapshot } from "@/lib/db/admin-products";
import { parseMoneyInput } from "@/lib/money";
import { database, withTransaction, type DatabaseTransaction } from "@/lib/database";
import { randomUUID } from "node:crypto";
import { isWarrantyPolicy, validTerms } from "@/lib/warranty";
import { getAdminSession } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { enqueueTelegramProductPublishedNotification } from "@/lib/db/telegram-notifications";
import type { AdminProductListStatus, AdminProductView, CheckoutInputMode, FulfillmentType } from "@/types/products";

export const dynamic = "force-dynamic";

function scheduleTelegramNotificationWorker() {
  after(async () => {
    try {
      const { processTelegramNotificationBatch } = await import("@/lib/telegram/notifications");
      await processTelegramNotificationBatch(25);
    } catch (error) {
      console.error("Telegram product notification worker failed", error);
    }
  });
}

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "catalog.read" });

  if (authError) {
    return authError;
  }

  const searchParams = new URL(request.url).searchParams;
  if (searchParams.get("snapshot") === "1") {
    const data = await getAdminProductSnapshot();
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (searchParams.get("warranty_templates") === "1") {
    const templates = await database()`
      select distinct on (warranty_policy, warranty_terms) name, warranty_policy, warranty_terms
      from public.shop_products where warranty_terms is not null and warranty_policy is not null
        and warranty_policy <> 'Không bảo hành'
      order by warranty_policy, warranty_terms, updated_at desc limit 100
    `;
    return NextResponse.json({ ok: true, data: templates }, { headers: { "Cache-Control": "no-store" } });
  }
  const productId = searchParams.get("id");
  if (productId) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)) {
      return NextResponse.json({ ok: false, message: "Mã sản phẩm không hợp lệ" }, { status: 400 });
    }
    const product = await getAdminProductById(productId);
    return NextResponse.json(
      { data: product, ok: Boolean(product) },
      { headers: { "Cache-Control": "no-store, max-age=0" }, status: product ? 200 : 404 },
    );
  }

  const page = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const pageSize = Number.parseInt(searchParams.get("page_size") ?? "40", 10);
  const providerCode = searchParams.get("provider_code")?.trim().toUpperCase() || null;
  const viewParam = searchParams.get("view")?.trim().toUpperCase() ?? "SHOP";
  const statusParam = searchParams.get("status")?.trim().toUpperCase() ?? "ACTIVE";
  const validViews = new Set<AdminProductView>(["SHOP", "SOURCE"]);
  const validStatuses = new Set<AdminProductListStatus>([
    "ACTIVE", "ATTENTION", "ALL", "HIDDEN", "OUT_OF_STOCK", "AVAILABLE", "RECENT",
  ]);
  if (!Number.isFinite(page) || page < 1 || !Number.isFinite(pageSize) || pageSize < 1 || pageSize > 100) {
    return NextResponse.json({ ok: false, message: "Phân trang không hợp lệ" }, { status: 400 });
  }
  if (providerCode && !/^[A-Z0-9_-]{1,64}$/.test(providerCode)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  if (!validViews.has(viewParam as AdminProductView) || !validStatuses.has(statusParam as AdminProductListStatus)) {
    return NextResponse.json({ ok: false, message: "Bộ lọc không hợp lệ" }, { status: 400 });
  }
  const products = await getAdminProductsPage({
    page,
    pageSize,
    providerCode,
    view: viewParam as AdminProductView,
    status: statusParam as AdminProductListStatus,
    query: searchParams.get("q") ?? "",
  });

  return NextResponse.json(
    { data: products, ok: true },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

function readFeaturedIds(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

async function bumpCatalogRevision(tx: DatabaseTransaction) {
  await tx`
    insert into private.settings (key, value, description)
    values ('catalog_revision', ${tx.json(randomUUID())}, 'Public catalog change revision')
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
}

async function supportsCompareAtPrice(tx: DatabaseTransaction) {
  const [row] = await tx<{ supported: boolean }[]>`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'shop_products' and column_name = 'compare_at_price'
    ) as supported
  `;
  return row?.supported === true;
}

function ownProductSlug(name: string, suffix: string) {
  const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${base || "san-pham"}-own-${suffix.slice(0, 8)}`;
}

export async function POST(request: Request) {
  const authError = await requireAdminApi(request, { permission: "catalog.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const body = await request.json().catch(() => null) as {
    compare_at_price?: number | string | null; cost_price?: number | string; description?: string | null; is_active?: boolean;
    name?: string; sell_price?: number | string; show_on_telegram?: boolean; show_on_web?: boolean; support_level?: string | null;
    warranty_terms?: unknown;
    warranty_policy?: string | null; fulfillment_mode?: FulfillmentType; checkout_input_mode?: CheckoutInputMode;
  } | null;
  const name = body?.name?.trim() ?? "";
  const hasSellPrice = body?.sell_price !== undefined && body.sell_price !== "";
  const requestedSellPrice = !hasSellPrice
    ? null
    : parseMoneyInput(body.sell_price);
  if (!name || !hasSellPrice || requestedSellPrice == null) {
    return NextResponse.json({ message: "Tên hoặc giá sản phẩm không hợp lệ", ok: false }, { status: 400 });
  }
  const sellPrice = requestedSellPrice;
  const compareAtPrice = body?.compare_at_price == null || body.compare_at_price === ""
    ? null
    : parseMoneyInput(body.compare_at_price);
  if (compareAtPrice != null && compareAtPrice <= sellPrice) {
    return NextResponse.json({ message: "Giá gốc phải lớn hơn giá bán shop", ok: false }, { status: 400 });
  }
  if (body?.warranty_policy != null && !isWarrantyPolicy(body.warranty_policy)) {
    return NextResponse.json({ message: "Chính sách bảo hành không hợp lệ", ok: false }, { status: 400 });
  }
  const terms = body?.warranty_terms;
  if (terms != null && !validTerms(terms)) {
    return NextResponse.json({ ok: false, message: "Thời hạn hoặc điều kiện bảo hành không hợp lệ" }, { status: 400 });
  }
  if (body?.warranty_policy === "Bảo hành full" && !terms?.usage) {
    return NextResponse.json({ ok: false, message: "Chọn thời hạn sử dụng cho bảo hành trọn gói" }, { status: 400 });
  }
  const externalId = `OWN-${randomUUID()}`;
  const fulfillmentMode = body?.fulfillment_mode ?? "MANUAL";
  if (!["API", "LOCAL_INVENTORY", "MANUAL"].includes(fulfillmentMode)) {
    return NextResponse.json({ message: "Cách giao hàng không hợp lệ", ok: false }, { status: 400 });
  }
  const checkoutInputMode = body?.checkout_input_mode ?? "NONE";
  if (!["NONE", "EMAIL"].includes(checkoutInputMode)) {
    return NextResponse.json({ message: "Thông tin đặt hàng không hợp lệ", ok: false }, { status: 400 });
  }

  try {
    const created = await withTransaction(async (tx) => {
      const [provider] = await tx<{ id: string }[]>`
        insert into private.providers (name, code, type, description, is_active)
        values ('Kho của tôi', 'OWN_STORE', 'MANUAL', 'Sản phẩm do shop tự quản lý thủ công.', true)
        on conflict (code) do update set is_active = true, updated_at = now()
        returning id
      `;
      const [providerProduct] = await tx<{ id: string }[]>`
        insert into private.provider_products (provider_id, external_product_id, name, cost_price, raw_data, is_active)
        values (${provider.id}, ${externalId}, ${name}, 0, ${tx.json({ category: "Kho của tôi", fulfillment_type: "MANUAL" })}, true)
        returning id
      `;
      const comparePriceSupported = await supportsCompareAtPrice(tx);
      const [shopProduct] = comparePriceSupported
        ? await tx<{ id: string }[]>`
            insert into public.shop_products (provider_product_id, slug, name, sell_price, compare_at_price, description, warranty_policy, warranty_terms, support_level, is_active, show_on_web, show_on_telegram, fulfillment_mode, checkout_input_mode)
            values (${providerProduct.id}, ${ownProductSlug(name, externalId)}, ${name}, ${sellPrice}, ${compareAtPrice}, ${body?.description ?? null}, ${body?.warranty_policy ?? null}, ${terms ? tx.json(terms) : null}, ${body?.support_level ?? "STANDARD"}, ${body?.is_active !== false}, ${body?.show_on_web !== false}, ${body?.show_on_telegram === true}, ${fulfillmentMode}, ${checkoutInputMode})
            returning id
          `
        : await tx<{ id: string }[]>`
            insert into public.shop_products (provider_product_id, slug, name, sell_price, description, warranty_policy, warranty_terms, support_level, is_active, show_on_web, show_on_telegram, fulfillment_mode, checkout_input_mode)
            values (${providerProduct.id}, ${ownProductSlug(name, externalId)}, ${name}, ${sellPrice}, ${body?.description ?? null}, ${body?.warranty_policy ?? null}, ${terms ? tx.json(terms) : null}, ${body?.support_level ?? "STANDARD"}, ${body?.is_active !== false}, ${body?.show_on_web !== false}, ${body?.show_on_telegram === true}, ${fulfillmentMode}, ${checkoutInputMode})
            returning id
          `;
      await bumpCatalogRevision(tx);
      await writeAuditLog({
        eventType: "ADMIN_PRODUCT_CREATED", actorType: "ADMIN", actorId: session?.adminId,
        authSessionId: session?.sessionId, outcome: "SUCCESS", entityType: "PRODUCT",
        entityId: shopProduct.id, metadata: { providerCode: "OWN_STORE" }, sql: tx,
      });
      const notificationCount = await enqueueTelegramProductPublishedNotification(tx, shopProduct.id);
      return { notificationCount, productId: shopProduct.id };
    });
    if (created.notificationCount > 0) scheduleTelegramNotificationWorker();
    const product = await getAdminProductById(created.productId);
    return NextResponse.json(
      { data: { product, product_id: created.productId }, ok: true },
      { headers: { "Cache-Control": "no-store, max-age=0" }, status: 201 },
    );
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Create failed", ok: false }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const authError = await requireAdminApi(request, { permission: "catalog.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const body = await request.json().catch(() => null) as { product_id?: string } | null;
  if (!body?.product_id) return NextResponse.json({ message: "Missing product_id", ok: false }, { status: 400 });
  const productId = body.product_id;

  try {
    await withTransaction(async (tx) => {
      const [product] = await tx<{ provider_product_id: string }[]>`
        select shop.provider_product_id from public.shop_products shop
        join private.provider_products provider_product on provider_product.id = shop.provider_product_id
        join private.providers provider on provider.id = provider_product.provider_id
        where shop.id = ${productId} and provider.code = 'OWN_STORE'
        for update
      `;
      if (!product) throw new Error("OWN_STORE_PRODUCT_REQUIRED");
      await tx`update public.shop_products set is_active = false, updated_at = now() where id = ${productId}`;
      await tx`
        update private.provider_products
        set is_active = false, archived_at = coalesce(archived_at, now()), updated_at = now()
        where id = ${product.provider_product_id}
      `;
      const [setting] = await tx<{ value: unknown }[]>`select value from private.settings where key = 'featured_product_ids' for update`;
      const featuredIds = new Set(readFeaturedIds(setting?.value));
      featuredIds.delete(productId);
      await tx`update private.settings set value = ${tx.json(Array.from(featuredIds))}, updated_at = now() where key = 'featured_product_ids'`;
      await bumpCatalogRevision(tx);
      await writeAuditLog({
        eventType: "PROVIDER_PRODUCT_ARCHIVED", actorType: "ADMIN", actorId: session?.adminId,
        authSessionId: session?.sessionId, outcome: "SUCCESS", entityType: "PRODUCT",
        entityId: productId, metadata: { providerCode: "OWN_STORE" }, sql: tx,
      });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const ownOnly = error instanceof Error && error.message === "OWN_STORE_PRODUCT_REQUIRED";
    return NextResponse.json({ message: ownOnly ? "Chỉ được lưu trữ sản phẩm Kho của tôi" : "Archive failed", ok: false }, { status: ownOnly ? 403 : error instanceof Error && error.message === "Chọn thời hạn sử dụng cho bảo hành trọn gói" ? 400 : 500 });
  }
}

export async function PATCH(request: Request) {
  const authError = await requireAdminApi(request, { permission: "catalog.write", mutation: true });

  if (authError) {
    return authError;
  }
  const session = await getAdminSession();

  const body = (await request.json()) as {
    bulk_action?: "visibility" | "featured" | "warranty";
    bulk_is_active?: boolean;
    bulk_is_featured?: boolean;
    bulk_provider_code?: string;
    source_warranty_policy?: string | null;
    bulk_warranty_policy?: string | null;
    product_ids?: string[];
    compare_at_price?: number | string | null;
    cost_price?: number | string;
    description?: string | null;
    is_active?: boolean;
    is_featured?: boolean;
    name?: string;
    product_id?: string;
    sell_price?: number | string;
    show_on_telegram?: boolean;
    show_on_web?: boolean;
    support_level?: string | null;
    warranty_terms?: unknown;
    warranty_policy?: string | null;
    fulfillment_mode?: FulfillmentType | null;
    checkout_input_mode?: CheckoutInputMode;
  };

  if (Array.isArray(body.product_ids) && body.product_ids.length > 0) {
    const productIds = Array.from(new Set(body.product_ids));
    if (productIds.length > 200 || productIds.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) {
      return NextResponse.json({ message: "Danh sách sản phẩm không hợp lệ", ok: false }, { status: 400 });
    }
    if (!body.bulk_action) {
      return NextResponse.json({ message: "Thiếu thao tác hàng loạt", ok: false }, { status: 400 });
    }
    if (body.bulk_action === "warranty" && body.bulk_warranty_policy != null && !isWarrantyPolicy(body.bulk_warranty_policy)) {
      return NextResponse.json({ message: "Chính sách bảo hành không hợp lệ", ok: false }, { status: 400 });
    }

    try {
      await withTransaction(async (tx) => {
        if (body.bulk_action === "visibility" && typeof body.bulk_is_active === "boolean") {
          await tx`update public.shop_products set is_active = ${body.bulk_is_active}, updated_at = now() where id = any(${productIds}::uuid[])`;
        } else if (body.bulk_action === "warranty") {
          await tx`update public.shop_products set warranty_policy = ${body.bulk_warranty_policy ?? null}, updated_at = now() where id = any(${productIds}::uuid[])`;
        } else if (body.bulk_action === "featured" && typeof body.bulk_is_featured === "boolean") {
          const [setting] = await tx<{ value: unknown }[]>`select value from private.settings where key = 'featured_product_ids' for update`;
          const featuredIds = new Set(readFeaturedIds(setting?.value));
          for (const id of productIds) {
            if (body.bulk_is_featured) featuredIds.add(id);
            else featuredIds.delete(id);
          }
          await tx`
            insert into private.settings (key, value, description)
            values ('featured_product_ids', ${tx.json(Array.from(featuredIds))}, 'Featured shop product ids')
            on conflict (key) do update set value = excluded.value, updated_at = now()
          `;
        } else {
          throw new Error("Thao tác hàng loạt không hợp lệ");
        }
        await bumpCatalogRevision(tx);
        await writeAuditLog({
          eventType: "ADMIN_PRODUCTS_BULK_ACTION", actorType: "ADMIN", actorId: session?.adminId,
          authSessionId: session?.sessionId, outcome: "SUCCESS", entityType: "PRODUCT",
          metadata: { action: body.bulk_action, count: productIds.length }, sql: tx,
        });
      });
      return NextResponse.json({ data: { updated_count: productIds.length }, ok: true });
    } catch (error) {
      return NextResponse.json({ message: error instanceof Error ? error.message : "Bulk update failed", ok: false }, { status: 500 });
    }
  }

  if (typeof body.bulk_is_active === "boolean" && typeof body.bulk_provider_code === "string") {
    const providerCode = body.bulk_provider_code.trim().toUpperCase();
    const bulkIsActive = body.bulk_is_active;
    if (!/^[A-Z0-9_-]{1,64}$/.test(providerCode) || providerCode === "ALL") {
      return NextResponse.json({ message: "Kho không hợp lệ", ok: false }, { status: 400 });
    }

    try {
      const updatedCount = await withTransaction(async (tx) => {
        const updated = await tx<{ id: string }[]>`
          update public.shop_products shop
          set is_active = ${bulkIsActive}, updated_at = now()
          from private.provider_products provider_product
          join private.providers provider on provider.id = provider_product.provider_id
          where shop.provider_product_id = provider_product.id
            and upper(provider.code) = ${providerCode}
          returning shop.id
        `;
        await writeAuditLog({
          eventType: "ADMIN_PRODUCTS_BULK_VISIBILITY", actorType: "ADMIN", actorId: session?.adminId,
          authSessionId: session?.sessionId, outcome: "SUCCESS", entityType: "PROVIDER",
          entityId: providerCode, metadata: { providerCode, isActive: bulkIsActive, updatedCount: updated.length }, sql: tx,
        });
        await bumpCatalogRevision(tx);
        return updated.length;
      });
      return NextResponse.json({ data: { updated_count: updatedCount }, ok: true });
    } catch (error) {
      return NextResponse.json({ message: error instanceof Error ? error.message : "Bulk update failed", ok: false }, { status: 500 });
    }
  }

  if (!body.product_id) {
    return NextResponse.json(
      { message: "Missing product_id", ok: false },
      { status: 400 },
    );
  }
  const productId = body.product_id;
  if (body.cost_price !== undefined && parseMoneyInput(body.cost_price) !== 0) {
    return NextResponse.json({ message: "Kho của tôi không sử dụng giá vốn", ok: false }, { status: 400 });
  }

  const shopProductPatch: Record<string, unknown> = {};

  if (typeof body.name === "string") {
    const name = body.name.trim();

    if (!name) {
      return NextResponse.json(
        { message: "Ten san pham khong duoc de trong", ok: false },
        { status: 400 },
      );
    }

    shopProductPatch.name = name;
  }

  if (body.sell_price !== undefined) {
    const sellPrice = parseMoneyInput(body.sell_price);

    if (sellPrice == null) {
      return NextResponse.json(
        { message: "Gia ban khong hop le. Co the nhap 12000, 12k hoac 12.000.", ok: false },
        { status: 400 },
      );
    }

    shopProductPatch.sell_price = sellPrice;
  }

  if ("compare_at_price" in body) {
    const compareAtPrice = body.compare_at_price == null || body.compare_at_price === ""
      ? null
      : parseMoneyInput(body.compare_at_price);
    if (body.compare_at_price != null && body.compare_at_price !== "" && compareAtPrice == null) {
      return NextResponse.json({ message: "Giá gốc không hợp lệ", ok: false }, { status: 400 });
    }
    shopProductPatch.compare_at_price = compareAtPrice;
  }

  if ("description" in body) {
    shopProductPatch.description = body.description;
  }

  const terms = body.warranty_terms;
  if (terms != null && !validTerms(terms)) {
    return NextResponse.json({ ok: false, message: "Thời hạn hoặc điều kiện bảo hành không hợp lệ" }, { status: 400 });
  }
  if (body.source_warranty_policy != null && !isWarrantyPolicy(body.source_warranty_policy)) {
    return NextResponse.json({ ok: false, message: "Bảo hành nguồn không hợp lệ" }, { status: 400 });
  }
  if ("warranty_policy" in body) {
    if (body.warranty_policy != null && !isWarrantyPolicy(body.warranty_policy)) {
      return NextResponse.json({ message: "Chính sách bảo hành không hợp lệ", ok: false }, { status: 400 });
    }
    shopProductPatch.warranty_policy = body.warranty_policy;
  }

  if ("support_level" in body) {
    shopProductPatch.support_level = body.support_level;
  }

  if ("fulfillment_mode" in body) {
    if (body.fulfillment_mode == null || !["API", "LOCAL_INVENTORY", "MANUAL"].includes(body.fulfillment_mode)) {
      return NextResponse.json({ message: "Cách giao hàng không hợp lệ", ok: false }, { status: 400 });
    }
    shopProductPatch.fulfillment_mode = body.fulfillment_mode;
  }

  if ("checkout_input_mode" in body) {
    if (body.checkout_input_mode == null || !["NONE", "EMAIL"].includes(body.checkout_input_mode)) {
      return NextResponse.json({ message: "Thông tin đặt hàng không hợp lệ", ok: false }, { status: 400 });
    }
    shopProductPatch.checkout_input_mode = body.checkout_input_mode;
  }

  if (typeof body.is_active === "boolean") {
    shopProductPatch.is_active = body.is_active;
  }

  if (typeof body.show_on_web === "boolean") {
    shopProductPatch.show_on_web = body.show_on_web;
  }

  if (typeof body.show_on_telegram === "boolean") {
    shopProductPatch.show_on_telegram = body.show_on_telegram;
  }

  let telegramNotificationCount = 0;
  try {
    await withTransaction(async (tx) => {
      const [auditBefore] = await tx<{
        name: string; sell_price: number; compare_at_price: number | null;
        warranty_policy: string | null; warranty_terms: { usage?: string } | null; support_level: string | null; is_active: boolean;
        show_on_web: boolean; show_on_telegram: boolean; fulfillment_mode: FulfillmentType | null;
        checkout_input_mode: CheckoutInputMode;
      }[]>`
        select name, sell_price, compare_at_price, warranty_policy, warranty_terms, support_level, is_active,
          show_on_web, show_on_telegram, fulfillment_mode, checkout_input_mode
        from public.shop_products where id = ${productId} for update
      `;
      if (!auditBefore) throw new Error("PRODUCT_NOT_FOUND");
      const nextPolicy = "warranty_policy" in body ? body.warranty_policy : auditBefore.warranty_policy;
      const nextTerms = "warranty_terms" in body ? terms : auditBefore.warranty_terms;
      if (nextPolicy === "Bảo hành full" && !nextTerms?.usage &&
          (auditBefore.warranty_policy !== nextPolicy || auditBefore.warranty_terms?.usage)) {
        throw new Error("Chọn thời hạn sử dụng cho bảo hành trọn gói");
      }
      const comparePriceSupported = await supportsCompareAtPrice(tx);
      if (!comparePriceSupported) delete shopProductPatch.compare_at_price;
      if (comparePriceSupported && ("compare_at_price" in shopProductPatch || "sell_price" in shopProductPatch)) {
        const [current] = await tx<{ sell_price: number; compare_at_price: number | null }[]>`
          select sell_price, compare_at_price from public.shop_products where id = ${productId}
        `;
        const nextSell = Number(shopProductPatch.sell_price ?? current?.sell_price ?? 0);
        const nextCompare = shopProductPatch.compare_at_price === undefined
          ? current?.compare_at_price
          : shopProductPatch.compare_at_price;
        if (nextCompare != null && Number(nextCompare) <= nextSell) throw new Error("Giá gốc phải lớn hơn giá bán shop");
      }
      await tx`
        update private.provider_products provider_product
        set cost_price = 0, updated_at = now()
        from private.providers provider, public.shop_products shop
        where shop.id = ${productId}
          and shop.provider_product_id = provider_product.id
          and provider.id = provider_product.provider_id
          and provider.code = 'OWN_STORE'
          and provider_product.cost_price <> 0
      `;
      if ("warranty_terms" in body) shopProductPatch.warranty_terms = terms ? tx.json(terms) : null;
      if ("source_warranty_policy" in body) {
        await tx`update private.provider_products pp set source_warranty_policy = ${body.source_warranty_policy ?? null}
          from public.shop_products sp, private.providers p
          where sp.id = ${productId} and pp.id = sp.provider_product_id and pp.provider_id = p.id and p.code <> 'OWN_STORE'`;
      }
      if (Object.keys(shopProductPatch).length > 0) {
        const keys = Object.keys(shopProductPatch);
        await tx`update public.shop_products set ${tx(shopProductPatch, ...keys)}, updated_at = now() where id = ${productId}`;
      }
      if (typeof body.is_featured === "boolean") {
        const [setting] = await tx<{ value: unknown }[]>`select value from private.settings where key = 'featured_product_ids' for update`;
        const featuredIds = new Set(readFeaturedIds(setting?.value));
        if (body.is_featured) featuredIds.add(productId);
        else featuredIds.delete(productId);
        await tx`
          insert into private.settings (key, value, description)
          values ('featured_product_ids', ${tx.json(Array.from(featuredIds))}, 'Featured shop product ids')
          on conflict (key) do update set value = excluded.value, updated_at = now()
        `;
      }
      if (Object.keys(shopProductPatch).length > 0 || typeof body.is_featured === "boolean") {
        await bumpCatalogRevision(tx);
      }
      const [auditAfter] = await tx<{
        name: string; sell_price: number; compare_at_price: number | null;
        warranty_policy: string | null; warranty_terms: { usage?: string } | null; support_level: string | null; is_active: boolean;
        show_on_web: boolean; show_on_telegram: boolean; fulfillment_mode: FulfillmentType | null;
        checkout_input_mode: CheckoutInputMode;
      }[]>`
        select name, sell_price, compare_at_price, warranty_policy, warranty_terms, support_level, is_active,
          show_on_web, show_on_telegram, fulfillment_mode, checkout_input_mode
        from public.shop_products where id = ${productId}
      `;
      const changedFields = [
        ...Object.keys(shopProductPatch),
        ...("source_warranty_policy" in body ? ["source_warranty_policy"] : []),
        ...(typeof body.is_featured === "boolean" ? ["is_featured"] : []),
      ];
      await writeAuditLog({
        eventType: "ADMIN_PRODUCT_UPDATED", actorType: "ADMIN", actorId: session?.adminId,
        authSessionId: session?.sessionId, outcome: "SUCCESS", entityType: "PRODUCT", entityId: productId,
        metadata: { changedFields, before: auditBefore, after: auditAfter }, sql: tx,
      });
      const becameVisibleOnTelegram = auditAfter?.is_active === true
        && auditAfter.show_on_telegram === true
        && !(auditBefore.is_active && auditBefore.show_on_telegram);
      if (becameVisibleOnTelegram) {
        telegramNotificationCount = await enqueueTelegramProductPublishedNotification(tx, productId);
      }
    });
  } catch (error) {
    const ownOnly = error instanceof Error && error.message === "OWN_STORE_PRODUCT_REQUIRED";
    return NextResponse.json({ message: ownOnly ? "Chỉ được sửa giá vốn của Kho của tôi" : error instanceof Error ? error.message : "Update failed", ok: false }, { status: ownOnly ? 403 : error instanceof Error && error.message === "Chọn thời hạn sử dụng cho bảo hành trọn gói" ? 400 : 500 });
  }

  if (telegramNotificationCount > 0) scheduleTelegramNotificationWorker();

  return NextResponse.json({ ok: true });
}
