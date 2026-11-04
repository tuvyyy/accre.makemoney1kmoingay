import { NextResponse, type NextRequest } from "next/server";
import {
  isStorefrontBlocked,
  isStorefrontPreviewRead,
  storefrontMaintenanceEnabled,
  storefrontMaintenanceHtml,
} from "@/lib/storefront-access";
import { hasStorefrontPreviewSession } from "@/lib/storefront-preview";

const FORCE_INTRO_HEADER = "x-acc-re-force-intro";

export async function proxy(request: NextRequest) {
  let preview = false;
  if (
    storefrontMaintenanceEnabled() &&
    isStorefrontBlocked(request.nextUrl.pathname)
  ) {
    const cookieName = process.env.NODE_ENV === "production" ? "__Host-customer_session" : "customer_session";
    preview = isStorefrontPreviewRead(request.nextUrl.pathname, request.method)
      && await hasStorefrontPreviewSession(request.cookies.get(cookieName)?.value);
    if (!preview) {
      const headers = {
        "Cache-Control": "no-store",
        "Retry-After": "60",
        "X-Robots-Tag": "noindex, nofollow",
      };
      if (request.nextUrl.pathname.toLowerCase().startsWith("/api/")) {
        return NextResponse.json(
          {
            ok: false,
            error: "STOREFRONT_MAINTENANCE",
            message: "Cửa hàng đang bảo trì. Bạn vẫn có thể đăng nhập và lấy OTP.",
          },
          { status: 503, headers },
        );
      }
      return new NextResponse(storefrontMaintenanceHtml, {
        status: 503,
        headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
      });
    }
  }
  const requestHeaders = new Headers(request.headers);
  if (request.nextUrl.searchParams.get("intro") === "1") requestHeaders.set(FORCE_INTRO_HEADER, "1");

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  if (preview) {
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("CDN-Cache-Control", "no-store");
    response.headers.set("Vercel-CDN-Cache-Control", "no-store");
    response.headers.set("Vary", "Cookie");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
