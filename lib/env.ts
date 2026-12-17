function csv(value: string | undefined) {
  return Array.from(new Set(
    (value ?? "")
      .split(",")
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean),
  ));
}

export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  databasePoolSize: Number.isFinite(Number(process.env.DATABASE_POOL_SIZE)) && Number(process.env.DATABASE_POOL_SIZE) > 0
    ? Math.max(1, Math.min(10, Math.floor(Number(process.env.DATABASE_POOL_SIZE)))) : 5,
  canbosoApiKey: process.env.CANBOSO_API_KEY ?? "",
  canbosoApiBaseUrl: process.env.CANBOSO_API_BASE_URL ?? "https://canboso.com",
  sunnycapcutApiKey: process.env.SUNNYCAPCUT_API_KEY ?? "",
  sunnycapcutApiBaseUrl: process.env.SUNNYCAPCUT_API_BASE_URL ?? "https://canboso.com",
  nasteleApiKey: process.env.NASTELE_API_KEY?.trim() ?? "",
  roboticvnApiKey: process.env.ROBOTICVN_API_KEY ?? "",
  roboticvnApiBaseUrl: process.env.ROBOTICVN_API_BASE_URL ?? "https://api.roboticvn.com",
  providerFulfillmentEnabled: process.env.PROVIDER_FULFILLMENT_ENABLED === "true",
  providerFulfillmentAllowedCodes: csv(process.env.PROVIDER_FULFILLMENT_ALLOWED_CODES),
  apiBKey: process.env.API_B_KEY ?? "",
  adminActionSecret: process.env.ADMIN_ACTION_SECRET ?? "",
  cronSecret: process.env.CRON_SECRET ?? "",
  deliveryEncryptionKeyV1: process.env.DELIVERY_ENCRYPTION_KEY_V1 ?? "",
  paymentProvider: process.env.PAYMENT_PROVIDER ?? "",
  payosClientId: process.env.PAYOS_CLIENT_ID ?? "",
  payosApiKey: process.env.PAYOS_API_KEY ?? "",
  payosChecksumKey: process.env.PAYOS_CHECKSUM_KEY ?? "",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
};
