export const DEFAULT_SHOP_MARKUP_VND = 20_000;

export function shopSellPrice(costPrice) {
  const parsedMarkup = Number(process.env.SHOP_PRICE_MARKUP_VND ?? DEFAULT_SHOP_MARKUP_VND);
  const markup = Number.isFinite(parsedMarkup) && parsedMarkup >= 0
    ? Math.round(parsedMarkup)
    : DEFAULT_SHOP_MARKUP_VND;
  const cost = Number(costPrice);
  return Math.max(0, Math.round(Number.isFinite(cost) ? cost : 0)) + markup;
}

export function usdCostToVnd(usdPrice, exchangeRate = 25_000) {
  const usd = Number(usdPrice);
  const rate = Number(exchangeRate);
  if (!Number.isFinite(usd) || usd <= 0 || !Number.isFinite(rate) || rate <= 0) return 0;
  return Math.round(usd * rate);
}

export function selectCanonicalShopProduct(rows = []) {
  return [...rows].sort((a, b) => {
    const visibility = Number(Boolean(b.is_active)) - Number(Boolean(a.is_active));
    if (visibility !== 0) return visibility;
    return Date.parse(String(b.updated_at ?? b.created_at ?? 0))
      - Date.parse(String(a.updated_at ?? a.created_at ?? 0));
  })[0] ?? null;
}
