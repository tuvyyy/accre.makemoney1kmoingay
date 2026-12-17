import "server-only";
import { database } from "@/lib/database";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";
import { env } from "@/lib/env";
import { parseProviderBalancePayload } from "@/lib/services/provider-balance-parser";
import { createRoboticvnClient, roboticvnBalance } from "@/lib/product-providers/roboticvn-client";
import { nasteleBalance } from "@/lib/product-providers/nastele-provider";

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
const singleBalanceCache = new Map<string, { expiresAt: number; value: ProviderBalance }>();
const singleBalanceRequests = new Map<string, Promise<ProviderBalance>>();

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

  if (code === "SUNNYCAPCUT") {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.hostname !== "canboso.com" || url.username || url.password) {
      return { code, name, endpoint: "", status: "ERROR" as const, message: "URL API Sunnycapcut không hợp lệ." };
    }
  }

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

async function fetchProviderBalances(): Promise<ProviderBalance[]> {
  const codes = ["CANBOSO", ...(env.sunnycapcutApiKey ? ["SUNNYCAPCUT"] : []),
    ...(env.roboticvnApiKey ? ["ROBOTICVN"] : []), ...(env.nasteleApiKey ? ["NASTELE"] : [])];
  const balances = await Promise.all(codes.map(fetchSingleProviderBalance));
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

  return balances;
}

async function fetchSingleProviderBalance(code: string): Promise<ProviderBalance> {
  switch (code) {
    case "NASTELE": {
      const source = { code, name: "Nastele", endpoint: "https://nastele.online/api/partner/balance" };
      if (!env.nasteleApiKey) return { ...source, status: "SKIPPED", message: "Thiếu NASTELE_API_KEY" };
      try {
        const amount = await nasteleBalance();
        return { ...source, status: "OK", amount, vndAmount: amount, currency: "VND", message: "Đã lấy số dư ví Nastele" };
      } catch {
        return { ...source, status: "ERROR", message: "Không lấy được số dư Nastele. Kiểm tra kết nối hoặc API key." };
      }
    }
    case "ROBOTICVN": {
      const source = { code, name: "RoboticVN", endpoint: "https://api.roboticvn.com/api/v2/wallet/balance" };
      if (!env.roboticvnApiKey) return { ...source, status: "SKIPPED", message: "Thiếu ROBOTICVN_API_KEY" };
      try {
        const amount = roboticvnBalance(await createRoboticvnClient(env.roboticvnApiKey, env.roboticvnApiBaseUrl)("/api/v2/wallet/balance"));
        return { ...source, status: "OK", amount, vndAmount: amount, currency: "VND", message: "Đã lấy số dư ví VND RoboticVN" };
      } catch {
        return { ...source, status: "ERROR", message: "Không lấy được số dư RoboticVN. Kiểm tra kết nối hoặc API key." };
      }
    }
    case "SUNNYCAPCUT": return checkBalance({ code, displayEndpoint: maskedBuyerV2BalanceEndpoint(env.sunnycapcutApiBaseUrl), endpoint: env.sunnycapcutApiKey ? buyerV2BalanceEndpoint(env.sunnycapcutApiBaseUrl, env.sunnycapcutApiKey) : joinUrl(env.sunnycapcutApiBaseUrl, "/api/v2/telegram-buyer/balance"), missingMessage: env.sunnycapcutApiKey ? undefined : "Thiếu SUNNYCAPCUT_API_KEY", name: "Sunnycapcut" });
    case "CANBOSO": return checkBalance({ code, displayEndpoint: maskedBuyerV2BalanceEndpoint(env.canbosoApiBaseUrl), endpoint: env.canbosoApiKey ? buyerV2BalanceEndpoint(env.canbosoApiBaseUrl, env.canbosoApiKey) : joinUrl(env.canbosoApiBaseUrl, "/api/v2/telegram-buyer/balance"), missingMessage: env.canbosoApiKey ? undefined : "Thiếu CANBOSO_API_KEY", name: "Bảo Thắng" });
    default: return { code, endpoint: "", message: "Kho không hỗ trợ truy vấn số dư", name: code, status: "SKIPPED" };
  }
}

async function persistSingleBalance(balance: ProviderBalance) {
  const effectiveBalance = balance.vndAmount ?? balance.amount;
  if (balance.status !== "OK" || effectiveBalance === undefined) return;
  const changed = await database()<Array<{ code: string }>>`
    update private.providers set balance_status = ${effectiveBalance > 0 ? "OK" : "LOW"}, updated_at = now()
    where code = ${balance.code} and balance_status is distinct from ${effectiveBalance > 0 ? "OK" : "LOW"}
    returning code
  `;
  if (changed.length) await database()`
    insert into private.settings (key, value, description)
    values ('catalog_revision', to_jsonb(gen_random_uuid()::text), 'Public catalog change revision')
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
}

export async function getProviderBalance(code: string, options: { forceRefresh?: boolean } = {}) {
  const normalized = code.trim().toUpperCase();
  if (isProviderDisconnected(normalized)) return { code: normalized, name: normalized, endpoint: "", status: "SKIPPED" as const, message: "Kết nối API kho này đã được gỡ." };
  const cached = singleBalanceCache.get(normalized);
  if (!options.forceRefresh && cached && cached.expiresAt > Date.now()) return cached.value;
  const active = singleBalanceRequests.get(normalized);
  if (!options.forceRefresh && active) return active;
  const request = fetchSingleProviderBalance(normalized)
    .then(async (value) => {
      await persistSingleBalance(value);
      singleBalanceCache.set(normalized, { expiresAt: Date.now() + BALANCE_CACHE_TTL_MS, value });
      return value;
    })
    .finally(() => singleBalanceRequests.delete(normalized));
  singleBalanceRequests.set(normalized, request);
  return request;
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

/**
 * Re-checks supplier wallets at most once a minute across all instances.
 * balance_status = 'LOW' turns every product of that supplier into CONTACT on the storefront;
 * without this it was only cleared when an admin opened the balances page or an order succeeded,
 * so a topped-up wallet could leave the shop stuck in CONTACT.
 */
export async function refreshProviderBalancesWhenDue() {
  const [claimed] = await database()<Array<{ claimed: boolean }>>`
    insert into private.settings as s (key, value, description, updated_at)
    values ('provider_balance_tick', to_jsonb(now()::text), 'Last automatic supplier balance check', now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
    where s.updated_at < now() - interval '60 seconds'
    returning true as claimed
  `;
  if (!claimed) return null;
  return getProviderBalances({ forceRefresh: true });
}
