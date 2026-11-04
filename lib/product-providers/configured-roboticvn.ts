import "server-only";
import { database } from "@/lib/database";
import { env } from "@/lib/env";
import { roboticvnUrl } from "./roboticvn-client";

let registration: Promise<void> | null = null;
export async function ensureConfiguredRoboticvn() {
  if (!env.roboticvnApiKey) return;
  if (!registration) registration = (async () => {
    const base = roboticvnUrl("/api/v2/me", env.roboticvnApiBaseUrl).origin;
    await database()`insert into private.providers(name,code,type,base_url,api_key_env_name,description,is_active)
      values('RoboticVN','ROBOTICVN','API',${base},'ROBOTICVN_API_KEY','RoboticVN API v2 · sản phẩm theo biến thể · ví VND',true)
      on conflict(code) do nothing`;
  })().catch(error => { registration = null; throw error; });
  await registration;
}
