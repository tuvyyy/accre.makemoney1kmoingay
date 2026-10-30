import "server-only";
import { database } from "@/lib/database";
import { env } from "@/lib/env";

let registration: Promise<void> | null = null;

// Insert metadata for this configured source; never store the API key in SQL.
// Existing rows retain the admin's active/archive settings.
export async function ensureConfiguredSunnycapcut() {
  if (!env.sunnycapcutApiKey) return;
  if (!registration) registration = (async () => {
    await database()`insert into private.providers(name,code,type,base_url,api_key_env_name,description,is_active)
      values('Sunnycapcut','SUNNYCAPCUT','API',${env.sunnycapcutApiBaseUrl},'SUNNYCAPCUT_API_KEY','Sunnycapcut Buyer API v2',true)
      on conflict(code) do nothing`;
  })().catch(error => { registration = null; throw error; });
  await registration;
}
