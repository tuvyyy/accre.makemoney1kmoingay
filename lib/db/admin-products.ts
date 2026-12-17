import "server-only";

import { fallbackProducts } from "@/lib/constants";
import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import type { AdminProductListQuery, AdminProductListResult, Product } from "@/types/products";
import type { Provider } from "@/types/providers";

type AdminProductListRow = Omit<Product, "provider" | "provider_product"> & {
  provider_code: string | null;
  provider_name: string | null;
  provider_type: Provider["type"] | null;
  provider_is_active: boolean | null;
  provider_product_name: string | null;
  provider_product_is_active: boolean | null;
  provider_product_created_at: string | null;
  provider_product_updated_at: string | null;
};

function toNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeProduct(row: Product): Product {
  return {
    ...row,
    sell_price: toNumber(row.sell_price),
    compare_at_price: row.compare_at_price == null ? null : toNumber(row.compare_at_price),
    cost_price: toNumber(row.cost_price),
    cost_price_known: row.cost_price_known ?? row.cost_price != null,
    provider_id: row.provider_product?.provider_id ?? row.provider_id ?? null,
    external_product_id: row.provider_product?.external_product_id ?? row.external_product_id ?? null,
    fulfillment_type: row.fulfillment_type ?? "API",
  };
}

function needsAttention(product: Product) {
  const isOwn = product.provider?.code?.toUpperCase() === "OWN_STORE";
  return product.is_active && (
    product.stock_status === "OUT_OF_STOCK"
    || product.stock_status === "DISABLED"
    || (!isOwn && product.cost_price_known === true && product.sell_price <= product.cost_price)
    || !product.provider
    || !product.provider_product
    || product.provider.is_active === false
    || product.provider_product.is_active === false
  );
}

function fallbackPage(query: AdminProductListQuery): AdminProductListResult {
  const providerCode = query.providerCode?.toUpperCase() ?? null;
  const needle = query.query.trim().toLocaleLowerCase("vi");
  const base = fallbackProducts.filter((product) => {
    const code = product.provider?.code?.toUpperCase() ?? "";
    if (["HSOULZ", "QUAN_CANBOSO", "VH_CANBOSO", "API_B", "MANUAL"].includes(code)) return false;
    if (providerCode === "API_ONLY" && code === "OWN_STORE") return false;
    if (providerCode && providerCode !== "API_ONLY" && code !== providerCode) return false;
    if (!needle) return true;
    return [product.name, product.slug, product.external_product_id, product.provider_product?.name]
      .some((value) => value?.toLocaleLowerCase("vi").includes(needle));
  });
  const counts = {
    all: base.length,
    active: base.filter((product) => product.is_active).length,
    hidden: base.filter((product) => !product.is_active).length,
    outOfStock: base.filter((product) => product.stock_status === "OUT_OF_STOCK").length,
    attention: base.filter(needsAttention).length,
  };
  const recentThreshold = Date.now() - (7 * 24 * 60 * 60 * 1000);
  const filtered = base.filter((product) => {
    if (query.status === "ALL") return true;
    if (query.status === "ACTIVE") return product.is_active;
    if (query.status === "HIDDEN") return !product.is_active;
    if (query.status === "OUT_OF_STOCK") return product.stock_status === "OUT_OF_STOCK";
    if (query.status === "AVAILABLE") return product.stock_status === "AVAILABLE";
    if (query.status === "ATTENTION") return needsAttention(product);
    return Date.parse(product.updated_at) >= recentThreshold;
  });
  const sorted = [...filtered].sort((left, right) => {
    if (query.view === "SOURCE") {
      return (left.provider_product?.name ?? left.name).localeCompare(right.provider_product?.name ?? right.name, "vi");
    }
    return Number(right.is_active) - Number(left.is_active)
      || Number(right.is_featured) - Number(left.is_featured)
      || left.name.localeCompare(right.name, "vi");
  });
  const page = Math.max(1, query.page);
  const pageSize = Math.min(100, Math.max(1, query.pageSize));
  const start = (page - 1) * pageSize;
  return { items: sorted.slice(start, start + pageSize), page, pageSize, total: sorted.length, counts };
}

export async function getAdminProductsPage(input: AdminProductListQuery): Promise<AdminProductListResult> {
  const query: AdminProductListQuery = {
    page: Math.max(1, Math.trunc(input.page)),
    pageSize: Math.min(100, Math.max(1, Math.trunc(input.pageSize))),
    providerCode: input.providerCode?.trim().toUpperCase() || null,
    view: input.view === "SOURCE" ? "SOURCE" : "SHOP",
    status: input.status,
    query: input.query.trim().slice(0, 120),
  };
  if (!hasDatabaseConfig()) return fallbackPage(query);
  const offset = (query.page - 1) * query.pageSize;
  const searchPattern = `%${query.query.replace(/[\\%_]/g, "\\$&")}%`;
  const [result] = await withDatabaseReadRetry((sql) => sql<Array<{
    counts: { active?: number; all?: number; attention?: number; hidden?: number; out_of_stock?: number } | null;
    items: AdminProductListRow[] | null;
    total: number;
  }>>`
    with source as (
      select
        sp.id, sp.provider_product_id, sp.slug, sp.name, sp.sell_price,
        sp.compare_at_price, sp.description, sp.warranty_policy, sp.warranty_terms, pp.source_warranty_policy, sp.support_level,
        coalesce(
          to_jsonb(sp)->>'checkout_input_mode',
          case when lower(sp.name) like '%gemini%' then 'EMAIL' else 'NONE' end
        ) as checkout_input_mode,
        sp.is_active,
        coalesce((to_jsonb(sp)->>'show_on_web')::boolean, true) as show_on_web,
        coalesce((to_jsonb(sp)->>'show_on_telegram')::boolean, false) as show_on_telegram,
        sp.created_at, sp.updated_at,
        pp.provider_id, pp.external_product_id, pp.cost_price,
        (pp.id is not null and pp.cost_price is not null) as cost_price_known,
        coalesce(pp.raw_data->>'category_name', pp.raw_data->>'category') as category,
        coalesce(pp.raw_data->>'image_url', pp.raw_data->>'thumbnail_url') as image_url,
        sp.fulfillment_mode,
        coalesce(sp.fulfillment_mode, pp.raw_data->>'fulfillment_type', 'API') as fulfillment_type,
        case
          when sp.fulfillment_mode = 'LOCAL_INVENTORY' then (
            select count(*)::text
            from private.product_inventory_items inv
            where inv.shop_product_id = sp.id and inv.status = 'AVAILABLE'
          )
          else coalesce(pp.raw_data->>'stock', pp.raw_data->>'quantity', pp.raw_data->'stats'->>'available', pp.raw_data->>'available', '')
        end as stock_raw,
        lower(coalesce(pp.raw_data->>'inStock', pp.raw_data->>'in_stock', pp.raw_data->>'available', '')) as stock_boolean_raw,
        lower(coalesce(pp.raw_data->>'api_enabled', 'true')) as api_enabled_raw,
        pp.id as provider_product_record_id,
        pp.name as provider_product_name,
        pp.is_active as provider_product_is_active,
        pp.created_at as provider_product_created_at,
        pp.updated_at as provider_product_updated_at,
        p.code as provider_code, p.name as provider_name, p.type as provider_type,
        p.is_active as provider_is_active,
        exists (
          select 1 from private.settings featured
          where featured.key = 'featured_product_ids' and featured.value ? sp.id::text
        ) as is_featured
      from public.shop_products sp
      left join private.provider_products pp on pp.id = sp.provider_product_id
      left join private.providers p on p.id = pp.provider_id
      where pp.archived_at is null
        and p.archived_at is null
        and coalesce(upper(p.code), '') not in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO', 'SUMISTORE', 'HATDE', 'HATDESHOP', 'GPT_GIA_RE', 'HIT_MEOW', 'LEHAI_PREMIUM', 'BLACKHATWORLD', 'BHW', 'VIOTP', 'API_B', 'MANUAL')
        and (
          ${query.providerCode}::text is null
          or (${query.providerCode} = 'API_ONLY' and coalesce(upper(p.code), '') <> 'OWN_STORE')
          or (${query.providerCode} <> 'API_ONLY' and upper(p.code) = ${query.providerCode})
        )
        and (${query.query} = '' or sp.name ilike ${searchPattern} escape '\\'
          or sp.slug ilike ${searchPattern} escape '\\'
          or coalesce(pp.name, '') ilike ${searchPattern} escape '\\'
          or coalesce(pp.external_product_id, '') ilike ${searchPattern} escape '\\')
    ), resolved as (
      select source.*,
        case when stock_raw ~ '^-?[0-9]+([.][0-9]+)?$' then stock_raw::numeric else null end as stock_quantity,
        (stock_raw ~ '^-?[0-9]+([.][0-9]+)?$' or stock_boolean_raw in ('true', 'false')) as stock_known,
        case
          when api_enabled_raw = 'false' then 'DISABLED'
          when provider_product_record_id is not null and provider_product_is_active = false then 'OUT_OF_STOCK'
          when stock_raw ~ '^-?[0-9]+([.][0-9]+)?$' and stock_raw::numeric <= 0 then 'OUT_OF_STOCK'
          when stock_boolean_raw = 'false' then 'OUT_OF_STOCK'
          when stock_raw ~ '^-?[0-9]+([.][0-9]+)?$' or stock_boolean_raw = 'true' then 'AVAILABLE'
          else 'UNKNOWN'
        end as stock_status
      from source
    ), base as (
      select resolved.*,
        (resolved.is_active and (
          resolved.stock_status in ('OUT_OF_STOCK', 'DISABLED')
          or (resolved.cost_price_known and coalesce(upper(resolved.provider_code), '') <> 'OWN_STORE' and resolved.sell_price <= resolved.cost_price)
          or resolved.provider_record_id is null
          or resolved.provider_product_record_id is null
          or resolved.provider_is_active = false
          or resolved.provider_product_is_active = false
        )) as needs_attention
      from (
        select resolved.*, p2.id as provider_record_id
        from resolved
        left join private.providers p2 on p2.code = resolved.provider_code
      ) resolved
    ), filtered as (
      select * from base
      where ${query.status} = 'ALL'
        or (${query.status} = 'ACTIVE' and is_active)
        or (${query.status} = 'HIDDEN' and not is_active)
        or (${query.status} = 'OUT_OF_STOCK' and stock_status = 'OUT_OF_STOCK')
        or (${query.status} = 'AVAILABLE' and stock_status = 'AVAILABLE')
        or (${query.status} = 'ATTENTION' and needs_attention)
        or (${query.status} = 'RECENT' and greatest(updated_at, coalesce(provider_product_updated_at, updated_at)) >= now() - interval '7 days')
    ), paged as (
      select
        id, provider_product_id, slug, name, sell_price, compare_at_price, description,
        warranty_policy, warranty_terms, source_warranty_policy, support_level, checkout_input_mode, is_active, show_on_web, show_on_telegram, created_at, updated_at,
        provider_id, external_product_id, cost_price, cost_price_known, category, image_url,
        fulfillment_mode, fulfillment_type, stock_quantity, stock_known, stock_status, is_featured,
        provider_code, provider_name, provider_type, provider_is_active,
        provider_product_name, provider_product_is_active,
        provider_product_created_at, provider_product_updated_at
      from filtered
      order by
        case when ${query.status} = 'RECENT' then greatest(updated_at, coalesce(provider_product_updated_at, updated_at)) end desc,
        case when ${query.view} = 'SHOP' then is_active::int end desc,
        case when ${query.view} = 'SHOP' then is_featured::int end desc,
        case when ${query.view} = 'SOURCE' then lower(coalesce(provider_product_name, name)) end asc,
        lower(name) asc,
        id asc
      limit ${query.pageSize} offset ${offset}
    )
    select
      coalesce((select jsonb_agg(to_jsonb(paged)) from paged), '[]'::jsonb) as items,
      (select count(*)::int from filtered) as total,
      (select jsonb_build_object(
        'all', count(*)::int,
        'active', count(*) filter (where is_active)::int,
        'hidden', count(*) filter (where not is_active)::int,
        'out_of_stock', count(*) filter (where stock_status = 'OUT_OF_STOCK')::int,
        'attention', count(*) filter (where needs_attention)::int
      ) from base) as counts
  `);
  const rows = result?.items ?? [];
  const items = rows.map((row) => {
    const provider = row.provider_id && row.provider_code ? {
      id: row.provider_id,
      name: row.provider_name ?? row.provider_code,
      code: row.provider_code,
      type: row.provider_type ?? "API",
      is_active: row.provider_is_active !== false,
    } as Provider : null;
    const providerProduct = row.provider_product_id ? {
      id: row.provider_product_id,
      provider_id: row.provider_id,
      external_product_id: row.external_product_id,
      name: row.provider_product_name ?? row.name,
      cost_price: toNumber(row.cost_price),
      is_active: row.provider_product_is_active !== false,
      created_at: row.provider_product_created_at ?? row.created_at,
      updated_at: row.provider_product_updated_at ?? row.updated_at,
      provider,
    } as Product["provider_product"] : null;
    return normalizeProduct({ ...row, provider, provider_product: providerProduct } as Product);
  });
  return {
    items,
    page: query.page,
    pageSize: query.pageSize,
    total: Number(result?.total ?? 0),
    counts: {
      all: Number(result?.counts?.all ?? 0),
      active: Number(result?.counts?.active ?? 0),
      hidden: Number(result?.counts?.hidden ?? 0),
      outOfStock: Number(result?.counts?.out_of_stock ?? 0),
      attention: Number(result?.counts?.attention ?? 0),
    },
  };
}

export async function getAdminProductById(productId: string): Promise<Product | null> {
  if (!hasDatabaseConfig()) return fallbackProducts.find((product) => product.id === productId) ?? null;
  const [row] = await withDatabaseReadRetry((sql) => sql<Product[]>`
    select sp.*, pp.source_warranty_policy,
      pp.provider_id, pp.external_product_id, pp.cost_price,
      (pp.id is not null and pp.cost_price is not null) as cost_price_known,
      coalesce(pp.raw_data->>'category_name', pp.raw_data->>'category') as category,
      coalesce(pp.raw_data->>'image_url', pp.raw_data->>'thumbnail_url') as image_url,
      case
        when coalesce(pp.raw_data->>'stock', pp.raw_data->>'quantity', pp.raw_data->'stats'->>'available', pp.raw_data->>'available', '') ~ '^-?[0-9]+([.][0-9]+)?$'
          then coalesce(pp.raw_data->>'stock', pp.raw_data->>'quantity', pp.raw_data->'stats'->>'available', pp.raw_data->>'available')::numeric
        else null
      end as stock_quantity,
      case
        when coalesce(pp.raw_data->>'stock', pp.raw_data->>'quantity', pp.raw_data->'stats'->>'available', pp.raw_data->>'available', '') ~ '^-?[0-9]+([.][0-9]+)?$' then true
        when lower(coalesce(pp.raw_data->>'inStock', pp.raw_data->>'in_stock', pp.raw_data->>'available', '')) in ('true', 'false') then true
        else false
      end as stock_known,
      case when lower(coalesce(pp.raw_data->>'api_enabled', 'true')) = 'false' then 'DISABLED'
        when pp.id is not null and pp.is_active = false then 'OUT_OF_STOCK'
        when coalesce(pp.raw_data->>'stock', pp.raw_data->>'quantity', pp.raw_data->'stats'->>'available', pp.raw_data->>'available', '') ~ '^-?[0-9]+([.][0-9]+)?$'
          and coalesce(pp.raw_data->>'stock', pp.raw_data->>'quantity', pp.raw_data->'stats'->>'available', pp.raw_data->>'available')::numeric <= 0 then 'OUT_OF_STOCK'
        when lower(coalesce(pp.raw_data->>'inStock', pp.raw_data->>'in_stock', pp.raw_data->>'available', '')) = 'false' then 'OUT_OF_STOCK'
        when coalesce(pp.raw_data->>'stock', pp.raw_data->>'quantity', pp.raw_data->'stats'->>'available', pp.raw_data->>'available', '') ~ '^-?[0-9]+([.][0-9]+)?$'
          or lower(coalesce(pp.raw_data->>'inStock', pp.raw_data->>'in_stock', pp.raw_data->>'available', '')) = 'true' then 'AVAILABLE'
        else 'UNKNOWN' end as stock_status,
      sp.fulfillment_mode,
      coalesce(sp.fulfillment_mode, pp.raw_data->>'fulfillment_type', 'API') as fulfillment_type,
      exists (
        select 1 from private.settings featured
        where featured.key = 'featured_product_ids' and featured.value ? sp.id::text
      ) as is_featured,
      jsonb_build_object('id', pp.id, 'provider_id', pp.provider_id, 'external_product_id', pp.external_product_id, 'name', pp.name, 'cost_price', pp.cost_price, 'raw_data', pp.raw_data, 'is_active', pp.is_active, 'created_at', pp.created_at, 'updated_at', pp.updated_at,
        'provider', case when p.id is null then null else to_jsonb(p) end) as provider_product,
      case when p.id is null then null else to_jsonb(p) end as provider
    from public.shop_products sp
    left join private.provider_products pp on pp.id = sp.provider_product_id
    left join private.providers p on p.id = pp.provider_id
    where sp.id = ${productId}
      and pp.archived_at is null
      and p.archived_at is null
      and coalesce(upper(p.code), '') not in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO', 'SUMISTORE', 'HATDE', 'HATDESHOP', 'GPT_GIA_RE', 'HIT_MEOW', 'LEHAI_PREMIUM', 'BLACKHATWORLD', 'BHW', 'VIOTP', 'API_B', 'MANUAL')
    limit 1
  `);
  return row ? normalizeProduct(row) : null;
}
