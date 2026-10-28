import { NextResponse } from "next/server";
import { env } from "@/lib/env";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function enforceRequestBodyLimit(request: Request, maxBytes: number) {
  const rawLength = request.headers.get("content-length");
  if (!rawLength) return null;
  const length = Number(rawLength);

  if (!Number.isFinite(length) || length < 0 || length > maxBytes) {
    return NextResponse.json(
      { ok: false, message: "Request body is too large" },
      { status: 413 },
    );
  }

  return null;
}

export function enforceSameOrigin(request: Request) {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return null;

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) {
    return NextResponse.json({ ok: false, message: "Invalid request origin" }, { status: 403 });
  }

  try {
    const originUrl = new URL(origin);
    const production = process.env.NODE_ENV === "production";
    const configuredHost = production ? new URL(env.appUrl).host : host;
    const allowedHosts = new Set<string>([configuredHost]);
    if (production) {
      if (process.env.VERCEL_PROJECT_PRODUCTION_URL) allowedHosts.add(process.env.VERCEL_PROJECT_PRODUCTION_URL);
      if (process.env.VERCEL_URL) allowedHosts.add(process.env.VERCEL_URL);
      if (process.env.VERCEL || configuredHost === "localhost:3000") allowedHosts.add(host);
    }

    if (!["http:", "https:"].includes(originUrl.protocol) || !allowedHosts.has(originUrl.host) || (production && originUrl.protocol !== "https:")) {
      return NextResponse.json({ ok: false, message: "Cross-origin request blocked" }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request origin" }, { status: 403 });
  }

  return null;
}

export function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}
