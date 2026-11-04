import "server-only";
import { readLimitedProviderText, secureProviderFetch } from "./security";

export function roboticvnUrl(path: string, baseUrl = "https://api.roboticvn.com") {
  const base = new URL(baseUrl);
  if (base.origin !== "https://api.roboticvn.com" || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("URL API RoboticVN không hợp lệ.");
  }
  if (!path.startsWith("/api/v2/") || path.includes("..")) throw new Error("Invalid RoboticVN API path");
  return new URL(path, base);
}

export class RoboticvnApiError extends Error {
  constructor(public status: number, public retryAfterSeconds?: number) {
    super(`RoboticVN HTTP ${status}`);
  }
}

export function createRoboticvnClient(apiKey: string, baseUrl?: string) {
  return async (path: string, body?: unknown): Promise<Record<string, unknown>> => {
    if (!apiKey) throw new Error("Thiếu ROBOTICVN_API_KEY");
    const response = await secureProviderFetch("ROBOTICVN", roboticvnUrl(path, baseUrl), {
      method: body === undefined ? "GET" : "POST",
      headers: { Accept: "application/json", "Accept-Language": "vi-VN", "Content-Type": "application/json", "x-api-key": apiKey },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const retry = Number(response.headers.get("retry-after"));
      throw new RoboticvnApiError(response.status, Number.isFinite(retry) && retry > 0 ? Math.min(300, Math.ceil(retry)) : undefined);
    }
    // Never put provider response bodies or credentials in error messages/logs.
    let payload: unknown;
    try { payload = JSON.parse(await readLimitedProviderText(response)); }
    catch { throw new Error("RoboticVN trả dữ liệu không hợp lệ."); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || "error" in payload) throw new Error("RoboticVN trả dữ liệu không hợp lệ.");
    return payload as Record<string, unknown>;
  };
}

export function roboticvnBalance(payload: Record<string, unknown>) {
  const amount = (payload.data as { vnd?: unknown } | undefined)?.vnd;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) throw new Error("RoboticVN không trả số dư VND hợp lệ.");
  return amount;
}
