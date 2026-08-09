import "server-only";
import { database } from "@/lib/database";
import { env } from "@/lib/env";
import { parseProviderBalancePayload } from "@/lib/services/provider-balance-parser";

export type ProviderBalanceStatus = "OK" | "ERROR" | "SKIPPED";

export type ProviderBalance = {
  code: string;
  name: string;
  endpoint: string;
  status: ProviderBalanceStatus;
  amount?: number;
  amountText?: string;
  vndAmount?: number;
  currency?: string;
  message: string;
};

const BALANCE_CACHE_TTL_MS = 60_000;
let balanceCache: { expiresAt: number; value: ProviderBalance[] } | null = null;
let balanceRequest: Promise<ProviderBalance[]> | null = null;

type FetchResult = {
  ok: boolean;
  status: number;
  payload: unknown;
};

function joinUrl(baseUrl: string, path: string) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = path.replace(/^\/+/, "");

  return `${cleanBase}/${cleanPath}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readPath(payload: unknown, path: string[]) {
  let current: unknown = payload;

  for (const key of path) {
    const record = asRecord(current);

    if (!record || !(key in record)) {
      return undefined;
    }

    current = record[key];
  }

  return current;
}

function pickString(payload: unknown, paths: string[][]) {
  for (const path of paths) {
    const value = readPath(payload, path);

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function responseMessage(payload: unknown, fallback: string) {
  return (
    pickString(payload, [
      ["message"],
      ["error"],
      ["data", "message"],
      ["data", "error"],
    ]) ?? fallback
  );
}

async function fetchJson(url: string, init?: RequestInit): Promise<FetchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
    const text = await response.text();
    let payload: unknown = text;

    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = { message: text || `HTTP ${response.status}` };
    }

    return {
      ok: response.ok,
      payload,
      status: response.status,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function balanceFromPayload(
  payload: unknown,
  { code, endpoint, name }: Pick<ProviderBalance, "code" | "endpoint" | "name">,
): ProviderBalance {
  const success = readPath(payload, ["success"]);

  if (success === false) {
    return {
      code,
      endpoint,
      message: responseMessage(payload, "Provider trả lỗi khi lấy số dư"),
      name,
      status: "ERROR",
    };
  }

  const parsed = parseProviderBalancePayload(payload);
  if (parsed) {
    return {
      ...parsed,
      code,
      endpoint,
      message: "Đã lấy số dư",
      name,
      status: "OK",
    };
  }

  return {
    code,
    endpoint,
    message: "Provider trả dữ liệu nhưng không thấy field số dư",
    name,
    status: "ERROR",
  };
}

async function checkBalance({
  code,
  displayEndpoint,
  endpoint,
  init,
  missingMessage,
  name,
}: {
  code: string;
  displayEndpoint?: string;
  endpoint: string;
  init?: RequestInit;
  missingMessage?: string;
  name: string;
}) {
  const safeEndpoint = displayEndpoint ?? endpoint;

  if (missingMessage) {
    return {
      code,
      endpoint: safeEndpoint,
      message: missingMessage,
      name,
      status: "SKIPPED" as const,
    };
  }

  try {
    const result = await fetchJson(endpoint, init);

    if (!result.ok) {
      return {
        code,
        endpoint: safeEndpoint,
        message: responseMessage(result.payload, `HTTP ${result.status}`),
        name,
        status: "ERROR" as const,
      };
    }

    return balanceFromPayload(result.payload, { code, endpoint: safeEndpoint, name });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không gọi được provider";

    return {
      code,
      endpoint: safeEndpoint,
      message,
      name,
      status: "ERROR" as const,
    };
  }
}

function buyerBalanceEndpoint(baseUrl: string, key: string) {
  const endpoint = new URL(joinUrl(baseUrl, "/api/telegram-buyer/balance"));
  endpoint.searchParams.set("key", key);

  return endpoint.toString();
}

function maskedBuyerBalanceEndpoint(baseUrl: string) {
  const endpoint = new URL(joinUrl(baseUrl, "/api/telegram-buyer/balance"));
  endpoint.searchParams.set("key", "***");

  return endpoint.toString();
}

function buyerV2BalanceEndpoint(baseUrl: string, key: string) {
  const endpoint = new URL(joinUrl(baseUrl, "/api/v2/telegram-buyer/balance"));
  endpoint.searchParams.set("key", key);

  return endpoint.toString();
}

function maskedBuyerV2BalanceEndpoint(baseUrl: string) {
  const endpoint = new URL(joinUrl(baseUrl, "/api/v2/telegram-buyer/balance"));
  endpoint.searchParams.set("key", "***");

  return endpoint.toString();
}

function viotpBalanceEndpoint(baseUrl: string, token: string) {
  const endpoint = new URL(joinUrl(baseUrl, "/users/balance"));
  endpoint.searchParams.set("token", token);
  return endpoint.toString();
}

function maskedViotpBalanceEndpoint(baseUrl: string) {
  const endpoint = new URL(joinUrl(baseUrl, "/users/balance"));
  endpoint.searchParams.set("token", "***");
  return endpoint.toString();
}

async function fetchProviderBalances(): Promise<ProviderBalance[]> {
  const balances = await Promise.all([
    checkBalance({
      code: "SUMISTORE",
      endpoint: joinUrl(env.sumistoreApiBaseUrl, "/api/tele-balance"),
      init: env.sumistoreApiId
        ? {
            headers: {
              "X-Tele-API-ID": env.sumistoreApiId,
            },
          }
        : undefined,
      missingMessage: env.sumistoreApiId ? undefined : "Thiếu SUMISTORE_API_ID",
      name: "Sumistore",
    }),
    checkBalance({
      code: "HATDE",
      endpoint: joinUrl(env.hatdeApiBaseUrl, "/balance"),
      init: env.hatdeApiKey
        ? {
            headers: {
              "X-API-Key": env.hatdeApiKey,
            },
          }
        : undefined,
      missingMessage: env.hatdeApiKey ? undefined : "Thiếu HATDE_API_KEY",
      name: "HatDeShop",
    }),
    checkBalance({
      code: "CANBOSO",
      displayEndpoint: maskedBuyerBalanceEndpoint(env.canbosoApiBaseUrl),
      endpoint: env.canbosoApiKey
        ? buyerBalanceEndpoint(env.canbosoApiBaseUrl, env.canbosoApiKey)
        : joinUrl(env.canbosoApiBaseUrl, "/api/telegram-buyer/balance"),
      missingMessage: env.canbosoApiKey ? undefined : "Thiếu CANBOSO_API_KEY",
      name: "CanBoSo",
    }),
    checkBalance({
      code: "QUAN_CANBOSO",
      displayEndpoint: maskedBuyerBalanceEndpoint(env.quanCanbosoApiBaseUrl),
      endpoint: env.quanCanbosoApiKey
        ? buyerBalanceEndpoint(env.quanCanbosoApiBaseUrl, env.quanCanbosoApiKey)
        : joinUrl(env.quanCanbosoApiBaseUrl, "/api/telegram-buyer/balance"),
      missingMessage:
        env.quanCanbosoApiEnabled && env.quanCanbosoApiKey
          ? undefined
          : "Thiếu QUAN_CANBOSO_API_KEY hoặc kho đang tắt",
      name: "Kho Quân",
    }),
    checkBalance({
      code: "VH_CANBOSO",
      displayEndpoint: maskedBuyerBalanceEndpoint(env.vhCanbosoApiBaseUrl),
      endpoint: env.vhCanbosoApiKey
        ? buyerBalanceEndpoint(env.vhCanbosoApiBaseUrl, env.vhCanbosoApiKey)
        : joinUrl(env.vhCanbosoApiBaseUrl, "/api/telegram-buyer/balance"),
      missingMessage:
        env.vhCanbosoApiEnabled && env.vhCanbosoApiKey
          ? undefined
          : "Thiếu VH_CANBOSO_API_KEY hoặc kho đang tắt",
      name: "Kho VH",
    }),
    checkBalance({
      code: "GPT_GIA_RE",
      endpoint: joinUrl(env.gptGiaReApiBaseUrl, "/account/balance"),
      init: env.gptGiaReApiKey
        ? { headers: { "X-API-Key": env.gptGiaReApiKey } }
        : undefined,
      missingMessage:
        env.gptGiaReApiEnabled && env.gptGiaReApiKey
          ? undefined
          : "Thiếu GPT_GIA_RE_API_KEY hoặc kho đang tắt",
      name: "GPT Giá Rẻ",
    }),
    checkBalance({
      code: "HIT_MEOW",
      displayEndpoint: maskedBuyerV2BalanceEndpoint(env.hitMeowApiBaseUrl),
      endpoint: env.hitMeowApiKey
        ? buyerV2BalanceEndpoint(env.hitMeowApiBaseUrl, env.hitMeowApiKey)
        : joinUrl(env.hitMeowApiBaseUrl, "/api/v2/telegram-buyer/balance"),
      missingMessage:
        env.hitMeowApiEnabled && env.hitMeowApiKey
          ? undefined
          : "Thiếu HIT_MEOW_API_KEY hoặc kho đang tắt",
      name: "Hit Meow",
    }),
    checkBalance({
      code: "LEHAI_PREMIUM",
      endpoint: joinUrl(env.lehaiPremiumApiBaseUrl, "/api/telegram-buyer/balance"),
      init: env.lehaiPremiumApiKey
        ? { headers: { "X-API-Key": env.lehaiPremiumApiKey } }
        : undefined,
      missingMessage:
        env.lehaiPremiumApiEnabled && env.lehaiPremiumApiKey
          ? undefined
          : "Thieu LEHAI_PREMIUM_API_KEY hoac kho dang tat",
      name: "LeHaiPremium",
    }),
    checkBalance({
      code: "VIOTP",
      displayEndpoint: maskedViotpBalanceEndpoint(env.viotpApiBaseUrl),
      endpoint: env.viotpApiToken
        ? viotpBalanceEndpoint(env.viotpApiBaseUrl, env.viotpApiToken)
        : joinUrl(env.viotpApiBaseUrl, "/users/balance"),
      missingMessage:
        env.viotpApiEnabled && env.viotpApiToken
          ? undefined
          : "Thiếu VIOTP_API_TOKEN hoặc dịch vụ đang tắt",
      name: "VIOTP - SIM Việt Nam",
    }),
    checkBalance({
      code: "BLACKHATWORLD",
      displayEndpoint: maskedBuyerBalanceEndpoint(env.buyerApiUrl),
      endpoint: env.buyerApiKey
        ? buyerBalanceEndpoint(env.buyerApiUrl, env.buyerApiKey)
        : joinUrl(env.buyerApiUrl, "/api/telegram-buyer/balance"),
      missingMessage:
        env.buyerApiEnabled && env.buyerApiKey
          ? undefined
          : "Thiếu BUYER_API_KEY hoặc BUYER_API_ENABLED đang tắt",
      name: "BlackHatWorld",
    }),
    checkBalance({
      code: "HSOULZ",
      displayEndpoint: env.hsoulzApiBaseUrl
        ? maskedBuyerBalanceEndpoint(env.hsoulzApiBaseUrl)
        : "Chưa cấu hình HSOULZ_API_BASE_URL",
      endpoint:
        env.hsoulzApiBaseUrl && env.hsoulzApiKey
          ? buyerBalanceEndpoint(env.hsoulzApiBaseUrl, env.hsoulzApiKey)
          : env.hsoulzApiBaseUrl || "Chưa cấu hình HSOULZ_API_BASE_URL",
      missingMessage:
        env.hsoulzApiEnabled && env.hsoulzApiBaseUrl && env.hsoulzApiKey
          ? undefined
          : "Thiếu HSOULZ_API_BASE_URL/HSOULZ_API_KEY hoặc HSOULZ_API_ENABLED đang tắt",
      name: "Hsoulz AIShopbot",
    }),
  ]);
  const balanceStatuses = balances.flatMap((balance) => {
    if (balance.status !== "OK") return [];
    const effectiveBalance = balance.vndAmount ?? balance.amount;
    if (effectiveBalance === undefined) return [];
    return [{ code: balance.code, balance_status: effectiveBalance > 0 ? "OK" : "LOW" }];
  });
  if (balanceStatuses.length > 0) {
    const changed = await database()<Array<{ code: string }>>`
      update private.providers provider
      set balance_status = source.balance_status, updated_at = now()
      from jsonb_to_recordset(${database().json(balanceStatuses)}::jsonb)
        as source(code text, balance_status text)
      where provider.code = source.code
        and provider.balance_status is distinct from source.balance_status
      returning provider.code
    `;
    if (changed.length > 0) {
      await database()`
        insert into private.settings (key, value, description)
        values ('catalog_revision', to_jsonb(gen_random_uuid()::text), 'Public catalog change revision')
        on conflict (key) do update set value = excluded.value, updated_at = now()
      `;
    }
  }

  return balances.map((balance) => {
    if (balance.code !== "BLACKHATWORLD" || balance.status !== "OK") return balance;
    if (balance.vndAmount !== undefined) return { ...balance, message: "Đã lấy số dư VND từ provider" };
    return {
      ...balance,
      message: "API hiện chỉ trả ví khách hàng USDT; không trả số dư VND đang thấy trong Telegram bot",
    };
  });
}

export async function getProviderBalances(options: { forceRefresh?: boolean } = {}): Promise<ProviderBalance[]> {
  const now = Date.now();
  if (!options.forceRefresh && balanceCache && balanceCache.expiresAt > now) {
    return balanceCache.value;
  }
  if (!options.forceRefresh && balanceRequest) return balanceRequest;

  balanceRequest = fetchProviderBalances()
    .then((value) => {
      balanceCache = { expiresAt: Date.now() + BALANCE_CACHE_TTL_MS, value };
      return value;
    })
    .finally(() => {
      balanceRequest = null;
    });

  return balanceRequest;
}
