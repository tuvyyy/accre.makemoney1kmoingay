// These API connections have been removed from the shop.
// Keep old orders and delivery formats readable without reconnecting providers.
export const DISCONNECTED_PROVIDER_CODES = [
  "SUMISTORE", "HATDE", "HATDESHOP", "GPT_GIA_RE", "HIT_MEOW",
  "LEHAI_PREMIUM", "BLACKHATWORLD", "BHW", "VIOTP",
];

export function isProviderDisconnected(code: string | null | undefined) {
  return DISCONNECTED_PROVIDER_CODES.includes(code?.trim().toUpperCase() ?? "");
}
