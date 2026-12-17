import "server-only";
import { database } from "@/lib/database";
import { env } from "@/lib/env";

let registration: Promise<void> | undefined;

export async function ensureConfiguredNastele() {
  if (!env.nasteleApiKey) return;
  registration ??= (async () => {
    await database()`insert into private.providers(name, code, type, base_url, api_key_env_name, description, is_active)
      values ('Nastele', 'NASTELE', 'API', 'https://nastele.online', 'NASTELE_API_KEY', 'Nastele Partner API v1 · ví VND', true)
      on conflict (code) do nothing`;
  })().catch(error => { registration = undefined; throw error; });
  await registration;
}
