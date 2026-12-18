import "server-only";
import { database } from "@/lib/database";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";
import {
  downloadStock, robotBatch, StockCooldown, stockSources,
  type RobotProduct, type StockRow, type StockSource,
} from "@/lib/product-providers/stock-snapshot";
import { isProviderSyncConfigured } from "./provider-sync-service";

type Source = {
  id: string; code: StockSource; synced: string | null; tick: number; products: RobotProduct[];
};

// One claim for the entire batch, including duplicate deliveries of the signed job.
// Do not hold a database transaction open during supplier requests.
async function claimStockTick() {
  const codes = stockSources.filter(code => !isProviderDisconnected(code) && isProviderSyncConfigured(code));
  if (!codes.length) return [];
  return database()<Source[]>`
    with tick as (
      insert into private.settings as s (key, value, description, updated_at)
      values ('provider_stock_tick', '0'::jsonb, 'Stock polling sequence', now())
      on conflict (key) do update set value = to_jsonb(s.value::bigint + 1), updated_at = now()
      where s.updated_at < now() - interval '4 seconds'
      returning value::bigint as n
    )
    select p.id, p.code, p.last_synced_at::text as synced, tick.n::int as tick,
      case when p.code = 'ROBOTICVN' then (
        select coalesce(jsonb_agg(r order by r.id), '[]'::jsonb) from (
          select pp.raw_data->>'product_id' as id,
            bool_or(coalesce(sp.is_active and sp.fulfillment_mode = 'API', false)) as selling
          from private.provider_products pp
          left join public.shop_products sp on sp.provider_product_id = pp.id
          where pp.provider_id = p.id and pp.is_active and pp.archived_at is null
            and pp.raw_data->>'product_id' ~ '^[a-zA-Z0-9_-]{1,120}$'
          group by pp.raw_data->>'product_id'
        ) r
      ) else '[]'::jsonb end as products
    from private.providers p cross join tick
    where p.code = any(${codes}::text[]) and p.is_active and p.archived_at is null
      and p.last_sync_status is distinct from 'RUNNING'
      and not exists (select 1 from private.settings s where s.key = 'stock_pause_' || p.code
                      and (s.value->>'until')::timestamptz > now())
  `;
}

async function applyStock(source: Source, rows: StockRow[]) {
  if (!rows.length) return 0;
  return database().begin(async tx => {
    // Ticks overlap at a 5-second cadence. Keep a per-supplier high-water mark
    // so a slow, older snapshot never overwrites a newer one.
    const fresh = await tx`
      insert into private.settings as s (key, value, description, updated_at)
      values ('stock_applied_' || ${source.code}::text, to_jsonb(${source.tick}::bigint), 'Latest applied stock tick', now())
      on conflict (key) do update set value = excluded.value, updated_at = now()
      where s.value::bigint < excluded.value::bigint
      returning s.key
    `;
    if (!fresh.length) return null;
    // The full catalog owns prices, visibility, and metadata. Discard this
    // snapshot if it raced a newer full sync or a more recent stock tick.
    const [result] = await tx<{ current: boolean; changed: number }[]>`
      with current_source as (
        select p.id from private.providers p
        where p.id = ${source.id} and p.is_active and p.archived_at is null
          and p.last_sync_status is distinct from 'RUNNING'
          -- Bind as text first: postgres.js serializes a timestamp through JS
          -- Date, which drops the microseconds used by this concurrency guard.
          and p.last_synced_at is not distinct from ${source.synced}::text::timestamptz
        for update skip locked
      ), changed as (
        update private.provider_products pp
        set raw_data = pp.raw_data || jsonb_build_object('stock', incoming.stock) ||
            case when ${source.code}::text in ('NASTELE', 'ROBOTICVN')
              then jsonb_build_object('in_stock', incoming.stock > 0)
              when jsonb_typeof(pp.raw_data->'availability') = 'object'
              then jsonb_build_object('availability', (pp.raw_data->'availability') ||
                      jsonb_build_object('available', incoming.stock))
              else '{}'::jsonb end,
            updated_at = now()
        from current_source c, jsonb_to_recordset(${tx.json(rows)}::jsonb) as incoming(external_id text, stock bigint)
        where pp.provider_id = c.id and pp.external_product_id = incoming.external_id
          and pp.is_active and pp.archived_at is null
          and pp.raw_data->>'stock' is distinct from incoming.stock::text
        returning pp.id
      )
      select exists (select 1 from current_source) as current, count(*)::int as changed from changed
    `;
    if (!result.current) return null;
    if (result.changed) {
      await tx`insert into private.settings(key, value, description)
        values ('catalog_revision', jsonb_build_object('id', gen_random_uuid()), 'Public catalog change revision')
        on conflict (key) do update set value = excluded.value, updated_at = now()`;
      await tx`select private.refresh_telegram_stock_transitions(${source.id}::uuid)`;
    }
    return result.changed;
  });
}

// RoboticVN needs one request per listing, so it keeps the old 20-second pace.
export const ROBOTICVN_TICK_STRIDE = 4;

// Compare the supplier listing with stored packages. Added or removed IDs need
// the full catalog sync, which creates, prices and hides shop products.
async function catalogChanged(source: Source, listing: string[] | null) {
  if (!listing?.length) return false;
  // The catalog sync deactivates delisted packages without archiving them, so
  // only an active package missing upstream counts as a removal.
  const stored = await database()<{ id: string; active: boolean }[]>`
    select external_product_id as id, is_active as active from private.provider_products
    where provider_id = ${source.id} and archived_at is null
  `;
  const known = new Set(stored.map(row => row.id));
  const upstream = new Set(listing);
  return listing.some(id => !known.has(id)) || stored.some(row => row.active && !upstream.has(row.id));
}

export async function syncProviderStock() {
  const sources = (await claimStockTick())
    .filter(source => source.code !== "ROBOTICVN" || source.tick % ROBOTICVN_TICK_STRIDE === 0);
  // Fetch in parallel but serialize writes on the shared pool. A slow detail
  // endpoint must not delay the three single-request inventories.
  const pending = sources.sort((a, b) => a.products.length - b.products.length).map(async source => {
    try {
      const ids = robotBatch(source.products, Math.floor(source.tick / ROBOTICVN_TICK_STRIDE));
      return { source, ...await downloadStock(source.code, ids) };
    } catch (error) {
      return { source, rows: undefined, listing: null, cooldown: error instanceof StockCooldown ? error.seconds : 0 };
    }
  });
  const results = [];
  for (const request of pending) {
    const { source, rows, listing, cooldown } = await request;
    try {
      if (cooldown) {
        await database()`
          insert into private.settings(key, value, description)
          values ('stock_pause_' || ${source.code}::text,
            jsonb_build_object('until', now() + ${cooldown}::int * interval '1 second'), 'Supplier cooldown')
          on conflict (key) do update set value = excluded.value, updated_at = now()
        `;
      }
      if (!rows) results.push({ code: source.code, ok: false, cooldown });
      else {
        const changed = await applyStock(source, rows);
        const catalog = await catalogChanged(source, listing ?? null).catch(() => false);
        results.push({ code: source.code, ok: true, checked: rows.length, catalog,
          ...(changed === null ? { skipped: "STALE_SNAPSHOT" } : { changed }) });
      }
    } catch {
      results.push({ code: source.code, ok: false, storage: true });
    }
  }
  return results;
}
