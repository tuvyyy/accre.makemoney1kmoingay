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
  sumistoreApiKey: process.env.SUMISTORE_API_KEY ?? "",
  sumistoreApiId:
    process.env.SUMISTORE_API_ID ?? process.env.SUMISTORE_API_KEY ?? "",
  sumistoreApiBaseUrl:
    process.env.SUMISTORE_API_BASE_URL ?? "https://sumistore.me",
  hatdeApiKey: process.env.HATDE_API_KEY ?? "",
  hatdeApiBaseUrl:
    process.env.HATDE_API_BASE_URL ?? "https://hatdeshop.store/openapi/v1",
  canbosoApiKey: process.env.CANBOSO_API_KEY ?? "",
  sunnycapcutApiKey: process.env.SUNNYCAPCUT_API_KEY ?? "",
  sunnycapcutApiBaseUrl: process.env.SUNNYCAPCUT_API_BASE_URL ?? "https://canboso.com",
  roboticvnApiKey: process.env.ROBOTICVN_API_KEY ?? "",
  roboticvnApiBaseUrl: process.env.ROBOTICVN_API_BASE_URL ?? "https://api.roboticvn.com",
  canbosoApiBaseUrl: process.env.CANBOSO_API_BASE_URL ?? "https://canboso.com",
  gptGiaReApiKey: process.env.GPT_GIA_RE_API_KEY ?? "",
  gptGiaReApiBaseUrl:
    process.env.GPT_GIA_RE_API_BASE_URL ??
    "https://telegram-shop-bot.giaixomdong.workers.dev/api/public/v1",
  gptGiaReApiEnabled: process.env.GPT_GIA_RE_API_ENABLED !== "false",
  hitMeowApiKey: process.env.HIT_MEOW_API_KEY ?? "",
  hitMeowApiBaseUrl:
    process.env.HIT_MEOW_API_BASE_URL ?? "https://canboso.com",
  hitMeowApiEnabled: process.env.HIT_MEOW_API_ENABLED !== "false",
  lehaiPremiumApiKey: process.env.LEHAI_PREMIUM_API_KEY ?? "",
  lehaiPremiumApiBaseUrl:
    process.env.LEHAI_PREMIUM_API_BASE_URL ?? "https://api.lehaipremium.me",
  lehaiPremiumApiEnabled: process.env.LEHAI_PREMIUM_API_ENABLED !== "false",
  viotpApiToken: process.env.VIOTP_API_TOKEN ?? "",
  viotpApiBaseUrl: process.env.VIOTP_API_BASE_URL ?? "https://api.viotp.com",
  viotpApiEnabled: process.env.VIOTP_API_ENABLED !== "false",
  buyerApiUrl:
    process.env.BUYER_API_URL ??
    "http://ec2-54-255-237-146.ap-southeast-1.compute.amazonaws.com:3002",
  buyerApiKey: process.env.BUYER_API_KEY ?? "",
  buyerApiEnabled: process.env.BUYER_API_ENABLED !== "false",
  providerFulfillmentEnabled: process.env.PROVIDER_FULFILLMENT_ENABLED === "true",
  providerFulfillmentAllowedCodes: csv(process.env.PROVIDER_FULFILLMENT_ALLOWED_CODES),
  buyerUsdToVnd: Number(process.env.BUYER_USD_TO_VND ?? "25000"),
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
