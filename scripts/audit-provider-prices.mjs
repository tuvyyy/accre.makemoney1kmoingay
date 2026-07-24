import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Missing DATABASE_URL");

const configuredMarkup = Number(process.env.SHOP_PRICE_MARKUP_VND ?? 20_000);
const markup = Number.isFinite(configuredMarkup) && configuredMarkup >= 0
  ? Math.round(configuredMarkup)
  : 20_000;

const sql = postgres(databaseUrl, {
  connect_timeout: 10,
  idle_timeout: 2,
  max: 1,
  prepare: false,
});

try {
  const providers = await sql`
    select
      provider.code,
      count(distinct provider_product.id) filter (where provider_product.is_active)::int as active_products,
      count(distinct shop_product.id) filter (where shop_product.is_active)::int as visible_products,
      count(distinct shop_product.id) filter (
        where shop_product.is_active and not provider_product.is_active
      )::int as visible_stale,
      count(distinct shop_product.id) filter (
        where provider_product.is_active
          and shop_product.sell_price < provider_product.cost_price
      )::int as below_cost,
      count(distinct shop_product.id) filter (
        where provider_product.is_active
          and provider.code <> 'OWN_STORE'
          and shop_product.sell_price <> provider_product.cost_price + ${markup}
      )::int as price_mismatch,
      min(provider_product.cost_price) filter (where provider_product.is_active)::numeric as min_cost,
      max(provider_product.cost_price) filter (where provider_product.is_active)::numeric as max_cost
    from private.providers provider
    left join private.provider_products provider_product
      on provider_product.provider_id = provider.id
    left join public.shop_products shop_product
      on shop_product.provider_product_id = provider_product.id
    group by provider.id
    order by provider.code
  `;

  const [integrity] = await sql`
    select
      count(*) filter (where provider_product.cost_price < 0)::int as negative_costs,
      count(*) filter (
        where provider_product.is_active and shop_product.id is null
      )::int as active_without_shop
    from private.provider_products provider_product
    left join public.shop_products shop_product
      on shop_product.provider_product_id = provider_product.id
  `;

  console.table(providers.map((provider) => ({
    provider: provider.code,
    active: provider.active_products,
    visible: provider.visible_products,
    stale_visible: provider.visible_stale,
    below_cost: provider.below_cost,
    price_mismatch: provider.price_mismatch,
    min_cost: provider.min_cost ?? "-",
    max_cost: provider.max_cost ?? "-",
  })));

  const failures = providers.filter((provider) =>
    provider.visible_stale > 0
    || provider.below_cost > 0
    || provider.price_mismatch > 0,
  );

  if (failures.length || integrity.negative_costs > 0 || integrity.active_without_shop > 0) {
    throw new Error(
      `Catalog price audit failed for ${failures.map((provider) => provider.code).join(", ") || "catalog integrity"}`,
    );
  }

  console.log(`PASS: active API products use cost + ${markup} VND; no stale product is visible.`);
} finally {
  await sql.end({ timeout: 1 });
}
