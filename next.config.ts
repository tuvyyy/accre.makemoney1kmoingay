import type { NextConfig } from "next";

const isVercel = Boolean(process.env.VERCEL);
const distDir = isVercel ? undefined : (process.env.NEXT_DIST_DIR?.trim() || undefined);

// These endpoints spawn Node outside the Next.js bundle.
const providerSyncFiles = [
  "./scripts/sync-sunnycapcut.mjs", "./scripts/sync-canboso.mjs",
  "./scripts/sync-nastele.mjs", "./scripts/nastele-catalog.mjs",
  "./scripts/sync-roboticvn.mjs", "./scripts/roboticvn-catalog.mjs",
  "./scripts/postgres-data-client.mjs", "./scripts/pricing.mjs",
  "./node_modules/postgres/**/*",
];

const nextConfig: NextConfig = {
  ...(distDir ? { distDir } : {}),
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/admin/providers": providerSyncFiles,
    "/api/cron/sync-providers": providerSyncFiles,
    "/api/cron/sync-stock": providerSyncFiles,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "img.vietqr.io",
      },
    ],
  },
  async headers() {
    const production = process.env.NODE_ENV === "production";
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://images.unsplash.com https://img.vietqr.io",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      ...(production ? ["upgrade-insecure-requests"] : []),
    ].join("; ");
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        { key: "X-Frame-Options", value: "DENY" },
        ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
      ],
    }];
  },
};

export default nextConfig;
