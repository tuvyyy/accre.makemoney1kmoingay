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
  archived_at?: string | null;
  health_status?: string | null;
  consecutive_failures?: number | null;
  circuit_open_until?: string | null;
  balance_status?: string | null;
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
  archived_at?: string | null;
  created_at: string;
  updated_at: string;
  provider?: Provider | null;
};

export type ProviderSupportChannel = "ZALO" | "TELEGRAM" | "WEBSITE" | "FACEBOOK" | "EMAIL" | "OTHER";

export type ProviderSupportContact = {
  id: string;
  provider_id: string;
  label: string;
  channel: ProviderSupportChannel;
  value: string | null;
  url: string | null;
  note: string | null;
  is_primary: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};
