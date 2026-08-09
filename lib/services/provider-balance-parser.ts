export type ParsedProviderBalance = {
  amount?: number;
  amountText?: string;
  currency?: string;
  vndAmount?: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readPath(payload: unknown, path: string[]) {
  let current: unknown = payload;
  for (const key of path) {
    const record = asRecord(current);
    if (!record || !(key in record)) return undefined;
    current = record[key];
  }
  return current;
}

function pickString(payload: unknown, paths: string[][]) {
  for (const path of paths) {
    const value = readPath(payload, path);
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function pickNumber(payload: unknown, paths: string[][]) {
  for (const path of paths) {
    const value = readPath(payload, path);
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const normalized = Number(value.replace(/[^\d.-]/g, ""));
      if (Number.isFinite(normalized)) return normalized;
    }
  }
  return undefined;
}

function currencyFromText(value: string | undefined) {
  if (!value) return undefined;
  if (/\bVND\b|[₫đ]/iu.test(value)) return "VND";
  if (/\bUSDT\b/iu.test(value)) return "USDT";
  return undefined;
}

function vndFromText(value: string | undefined) {
  if (!value || !/\bVND\b|[₫đ]/iu.test(value)) return undefined;
  const digits = value.replace(/[^\d-]/g, "");
  if (!digits) return undefined;
  const amount = Number(digits);
  return Number.isFinite(amount) ? amount : undefined;
}

export function parseProviderBalancePayload(payload: unknown): ParsedProviderBalance | null {
  const amountText = pickString(payload, [
    ["balanceText"], ["balance_text"], ["data", "balanceText"],
    ["data", "balance_text"], ["data", "balance_display"], ["owner", "balance_text"],
  ]);
  const explicitVndAmount = pickNumber(payload, [
    ["balanceVnd"], ["balance_vnd"], ["vndBalance"], ["vnd_balance"],
    ["data", "balanceVnd"], ["data", "balance_vnd"],
    ["data", "vndBalance"], ["data", "vnd_balance"],
    ["owner", "balanceVnd"], ["owner", "balance_vnd"],
    ["owner", "vndBalance"], ["owner", "vnd_balance"],
  ]);
  const amount = pickNumber(payload, [
    ["balance"], ["current_balance"], ["data", "balance"],
    ["data", "current_balance"], ["data", "wallet", "balance"], ["owner", "balance"],
  ]);
  const declaredCurrency = pickString(payload, [
    ["walletCurrency"], ["currency"], ["data", "walletCurrency"],
    ["data", "currency"], ["data", "wallet", "currency"],
  ]);
  const currency = declaredCurrency?.toUpperCase() ?? currencyFromText(amountText);
  const vndAmount = explicitVndAmount ?? (
    currency === "VND" ? amount ?? vndFromText(amountText) : vndFromText(amountText)
  );

  if (!amountText && amount === undefined && vndAmount === undefined) return null;
  return { amount, amountText, currency, vndAmount };
}
