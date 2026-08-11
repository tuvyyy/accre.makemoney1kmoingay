export type ProviderType = "API" | "MANUAL";

export type Provider = {
  id: string;
  name: string;
  code: string;
  type: ProviderType;
  base_url: string | null;
  api_key_env_name: string | null;
  description: string | null;
  is_active: boolean;
  last_synced_at?: string | null;
  last_sync_status?: "NEVER" | "RUNNING" | "SUCCESS" | "FAILED";
  last_sync_message?: string | null;
  last_sync_stats?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type ProviderProduct = {
  id: string;
  provider_id: string | null;
  external_product_id: string | null;
  name: string;
  cost_price: number;
  raw_data: Record<string, unknown> | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  provider?: Provider | null;
};
