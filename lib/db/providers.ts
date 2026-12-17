import { ensureConfiguredSunnycapcut } from "@/lib/product-providers/configured-sunnycapcut";
import { ensureConfiguredNastele } from "@/lib/product-providers/configured-nastele";
import { ensureConfiguredRoboticvn } from "@/lib/product-providers/configured-roboticvn";
import "server-only";

import { fallbackProviders } from "@/lib/constants";
import { hasDatabaseConfig, withDatabaseReadRetry } from "@/lib/database";
import type { Provider } from "@/types/providers";

export async function getProviders(): Promise<Provider[]> {
  if (!hasDatabaseConfig()) return fallbackProviders;
  try {
    await ensureConfiguredSunnycapcut();
    await ensureConfiguredRoboticvn();
    await ensureConfiguredNastele();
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
    await ensureConfiguredNastele();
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
