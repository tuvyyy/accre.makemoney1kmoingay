import postgres from "postgres";

const TABLES = {
  providers: ["private", "providers"],
  provider_products: ["private", "provider_products"],
  settings: ["private", "settings"],
  shop_products: ["public", "shop_products"],
};

const SHOP_LOCAL_COLUMNS = new Set([
  "is_active",
  "show_on_web",
  "show_on_telegram",
  "name",
  "sell_price",
  "compare_at_price",
  "description",
  "warranty_policy",
  "support_level",
  "fulfillment_mode",
  "checkout_input_mode",
]);

function quoted(value) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error("Unsafe SQL identifier");
  return `"${value}"`;
}

export function prepareSyncUpsert(table, inputRows, conflictValue = "") {
  const rows = table === "shop_products"
    ? inputRows.map((row) => ({
        ...Object.fromEntries(
          Object.entries(row).filter(([column]) => !["show_on_web", "show_on_telegram"].includes(column)),
        ),
        is_active: false,
      }))
    : inputRows;
  const conflict = conflictValue.split(",").map((item) => item.trim()).filter(Boolean);
  const columns = Object.keys(rows[0] ?? {});
  const updateColumns = columns
    .filter((column) => !conflict.includes(column))
    .filter((column) => table !== "shop_products" || !SHOP_LOCAL_COLUMNS.has(column));
  return { columns, conflict, rows, updateColumns };
}

export function prepareSyncUpdate(table, values) {
  if (table !== "shop_products") return values;
  return Object.fromEntries(
    Object.entries(values).filter(([column]) => !SHOP_LOCAL_COLUMNS.has(column)),
  );
}

class Query {
  constructor(sql, table) { this.sql = sql; this.table = table; this.filters = []; this.mode = "select"; this.columns = "*"; }
  select(columns = "*") { this.columns = columns; return this; }
  upsert(rows, options = {}) { this.mode = "upsert"; this.rows = Array.isArray(rows) ? rows : [rows]; this.conflict = options.onConflict ?? ""; return this; }
  update(values) { this.mode = "update"; this.values = prepareSyncUpdate(this.table, values); return this; }
  eq(column, value) { this.filters.push({ column, value, many: false }); return this; }
  in(column, value) { this.filters.push({ column, value, many: true, negate: false }); return this; }
  notIn(column, value) { this.filters.push({ column, value, many: true, negate: true }); return this; }
  single() { this.wantSingle = true; return this; }
  then(resolve, reject) { return this.execute().then(resolve, reject); }
  async execute() {
    try {
      const [schema, table] = TABLES[this.table] ?? [];
      if (!schema) throw new Error(`Table ${this.table} is not available to sync scripts`);
      if (this.mode === "upsert") {
        if (!this.rows?.length) return { data: [], error: null };
        // Catalog sync owns provider availability, never the admin's storefront visibility.
        // Existing rows retain is_active; newly discovered products stay hidden for review.
        const { columns, conflict, rows, updateColumns } = prepareSyncUpsert(this.table, this.rows, this.conflict);
        const update = updateColumns
          .map((column) => `${quoted(column)} = excluded.${quoted(column)}`)
          .join(", ");
        const conflictClause = conflict.length
          ? (update
              ? `on conflict (${conflict.map(quoted).join(", ")}) do update set ${update}`
              : `on conflict (${conflict.map(quoted).join(", ")}) do nothing`)
          : "";
        const result = await this.sql`
          insert into ${this.sql(schema)}.${this.sql(table)} ${this.sql(rows, ...columns)}
          ${this.sql.unsafe(conflictClause)}
          returning *
        `;
        return { data: this.wantSingle ? result[0] ?? null : result, error: null };
      }
      const filterParams = [];
      const where = this.filters.map((filter) => {
        filterParams.push(filter.value);
        if (!filter.many) return `${quoted(filter.column)} = $${filterParams.length}`;
        const comparison = `${quoted(filter.column)} = any($${filterParams.length})`;
        return filter.negate ? `not (${comparison})` : comparison;
      });
      const whereSql = where.length ? ` where ${where.join(" and ")}` : "";
      if (this.mode === "update") {
        const columns = Object.keys(this.values);
        if (columns.length === 0) return { data: [], error: null };
        const params = [...columns.map((column) => this.values[column]), ...filterParams];
        const setSql = columns.map((column, index) => `${quoted(column)} = $${index + 1}`).join(", ");
        const shiftedWhere = whereSql.replace(/\$(\d+)/g, (_, value) => `$${Number(value) + columns.length}`);
        const result = await this.sql.unsafe(`update ${quoted(schema)}.${quoted(table)} set ${setSql}${shiftedWhere} returning *`, params);
        return { data: result, error: null };
      }
      if (this.columns !== "*" && !/^([a-z_][a-z0-9_]*)(\s*,\s*[a-z_][a-z0-9_]*)*$/i.test(this.columns)) throw new Error("Unsafe select columns");
      const selected = this.columns === "*" ? "*" : this.columns.split(",").map((item) => quoted(item.trim())).join(", ");
      const result = await this.sql.unsafe(`select ${selected} from ${quoted(schema)}.${quoted(table)}${whereSql}`, filterParams);
      return { data: this.wantSingle ? result[0] ?? null : result, error: null };
    } catch (error) { return { data: null, error }; }
  }
}

export function createDataClient(databaseUrl) {
  const sql = postgres(databaseUrl, {
    connect_timeout: 10,
    idle_timeout: 2,
    max: 1,
    prepare: false,
  });
  return {
    from(table) { return new Query(sql, table); },
    async syncShopProductsByProviderProductId(inputRows) {
      if (!inputRows?.length) return { inserted: 0, preserved: 0 };
      const providerProductIds = [...new Set(
        inputRows.map((row) => row.provider_product_id).filter(Boolean),
      )];
      const existing = providerProductIds.length
        ? await sql`
            select distinct provider_product_id
            from public.shop_products
            where provider_product_id = any(${providerProductIds})
          `
        : [];
      const existingSet = new Set(existing.map((row) => String(row.provider_product_id)));
      const newRows = inputRows.filter((row) => !existingSet.has(String(row.provider_product_id)));
      if (!newRows.length) {
        return { inserted: 0, preserved: inputRows.length };
      }
      const { columns, rows } = prepareSyncUpsert("shop_products", newRows, "slug");
      const inserted = await sql`
        insert into public.shop_products ${sql(rows, ...columns)}
        on conflict ("slug") do nothing
        returning id
      `;
      return {
        inserted: inserted.length,
        preserved: inputRows.length - newRows.length,
      };
    },
    async finalizeProviderCatalog({ providerId, currentExternalIds }) {
      const externalIds = [...new Set(
        (currentExternalIds ?? []).map((value) => String(value)).filter(Boolean),
      )];
      if (!providerId || externalIds.length === 0) {
        throw new Error("Cannot finalize an empty provider catalog");
      }

      const configuredMarkup = Number(process.env.SHOP_PRICE_MARKUP_VND ?? 20_000);
      const markup = Number.isFinite(configuredMarkup) && configuredMarkup >= 0
        ? Math.round(configuredMarkup)
        : 20_000;

      return sql.begin(async (transaction) => {
        const staleProviderProducts = await transaction`
          update private.provider_products
          set is_active = false,
              updated_at = now()
          where provider_id = ${providerId}
            and not (external_product_id = any(${externalIds}))
            and is_active
          returning id
        `;

        const hiddenShopProducts = await transaction`
          update public.shop_products shop_product
          set is_active = false,
              updated_at = now()
          from private.provider_products provider_product
          where provider_product.id = shop_product.provider_product_id
            and provider_product.provider_id = ${providerId}
            and not (provider_product.external_product_id = any(${externalIds}))
            and shop_product.is_active
          returning shop_product.id
        `;

        // Preserve admin-curated sell_price on existing products; only backfill
        // rows whose sell_price is missing or non-positive.
        const repricedShopProducts = await transaction`
          update public.shop_products shop_product
          set sell_price = provider_product.cost_price + ${markup},
              updated_at = now()
          from private.provider_products provider_product
          where provider_product.id = shop_product.provider_product_id
            and provider_product.provider_id = ${providerId}
            and provider_product.external_product_id = any(${externalIds})
            and (shop_product.sell_price is null or shop_product.sell_price <= 0)
          returning shop_product.id
        `;

        const stats = {
          fetched: externalIds.length,
          stale: staleProviderProducts.length,
          hidden: hiddenShopProducts.length,
          repriced: repricedShopProducts.length,
          markup,
        };

        await transaction`
          update private.providers
          set last_synced_at = now(),
              last_sync_status = 'SUCCESS',
              last_sync_message = ${`Synced ${externalIds.length} products`},
              last_sync_stats = ${transaction.json(stats)},
              updated_at = now()
          where id = ${providerId}
        `;

        await transaction`
          insert into private.settings (key, value, description)
          values (
            'catalog_revision',
            ${transaction.json({ provider_id: providerId, synced_at: new Date().toISOString() })},
            'Public catalog change revision'
          )
          on conflict (key) do update
          set value = excluded.value,
              updated_at = now()
        `;

        // The database function compares normalized snapshots and only enqueues
        // real AVAILABLE <-> OUT_OF_STOCK transitions. Telegram delivery stays
        // outside the provider sync transaction.
        await transaction`
          select private.refresh_telegram_stock_transitions(${providerId}::uuid)
        `;

        return stats;
      });
    },
    end() { return sql.end(); },
  };
}
