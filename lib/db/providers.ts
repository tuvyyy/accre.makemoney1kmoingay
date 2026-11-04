import { ensureConfiguredSunnycapcut } from "@/lib/product-providers/configured-sunnycapcut";
import { ensureConfiguredRoboticvn } from "@/lib/product-providers/configured-roboticvn";
import "server-only";

import { fallbackProducts, fallbackProviders } from "@/lib/constants";
import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import type { Provider } from "@/types/providers";

export async function getProviders(): Promise<Provider[]> {
  if (!hasDatabaseConfig()) return fallbackProviders;
  try {
    await ensureConfiguredSunnycapcut();
    await ensureConfiguredRoboticvn();
    return await withDatabaseReadRetry((sql) => sql<Provider[]>`
      select * from private.providers
      where archived_at is null
        and code not in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO', 'API_B', 'MANUAL') and upper(code) not in ('SUMISTORE', 'HATDE', 'HATDESHOP', 'GPT_GIA_RE', 'HIT_MEOW', 'LEHAI_PREMIUM', 'BLACKHATWORLD', 'BHW', 'VIOTP', 'API_B', 'MANUAL')
      order by created_at
    `);
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[db fallback] getProviders", error instanceof Error ? error.message : error);
    }
    return fallbackProviders;
  }
}

export async function getAdminProviders(): Promise<Provider[]> {
  if (!hasDatabaseConfig()) return fallbackProviders;
  try {
    await ensureConfiguredSunnycapcut();
    await ensureConfiguredRoboticvn();
    return await withDatabaseReadRetry((sql) => sql<Provider[]>`
      select * from private.providers
      where code not in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO', 'API_B', 'MANUAL') and upper(code) not in ('SUMISTORE', 'HATDE', 'HATDESHOP', 'GPT_GIA_RE', 'HIT_MEOW', 'LEHAI_PREMIUM', 'BLACKHATWORLD', 'BHW', 'VIOTP', 'API_B', 'MANUAL')
      order by archived_at nulls first, created_at
    `);
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[db fallback] getAdminProviders", error instanceof Error ? error.message : error);
    }
    return fallbackProviders;
  }
}

export async function getAdminProductProviderSummary() {
  if (!hasDatabaseConfig()) {
    const counts = new Map<string, { code: string; count: number; name: string }>();
    for (const product of fallbackProducts) {
      const code = product.provider?.code ?? "UNKNOWN";
      const name = product.provider?.name ?? "Không rõ kho";
      const current = counts.get(code);
      counts.set(code, { code, name, count: (current?.count ?? 0) + 1 });
    }
    return Array.from(counts.values());
  }

  return withDatabaseReadRetry((sql) => sql<Array<{ code: string; count: number; name: string }>>`
    select coalesce(p.code, 'UNKNOWN') as code,
      coalesce(p.name, 'Không rõ kho') as name,
      count(*)::int as count
    from public.shop_products sp
    left join private.provider_products pp on pp.id = sp.provider_product_id
    left join private.providers p on p.id = pp.provider_id
    where coalesce(p.code, '') not in ('HSOULZ', 'QUAN_CANBOSO', 'VH_CANBOSO', 'SUMISTORE', 'HATDE', 'HATDESHOP', 'GPT_GIA_RE', 'HIT_MEOW', 'LEHAI_PREMIUM', 'BLACKHATWORLD', 'BHW', 'VIOTP', 'API_B', 'MANUAL')
    group by p.code, p.name
    order by p.name
  `);
}
