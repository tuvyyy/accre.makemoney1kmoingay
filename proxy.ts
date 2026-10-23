import { NextResponse, type NextRequest } from "next/server";
import {
  isStorefrontBlocked,
  storefrontMaintenanceEnabled,
  storefrontMaintenanceHtml,
} from "@/lib/storefront-access";

const FORCE_INTRO_HEADER = "x-acc-re-force-intro";

export function proxy(request: NextRequest) {
  if (
    storefrontMaintenanceEnabled() &&
    isStorefrontBlocked(request.nextUrl.pathname)
  ) {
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
          message:
            "Cửa hàng đang bảo trì. Bạn vẫn có thể đăng nhập và lấy OTP.",
        },
        { status: 503, headers },
      );
    }
    return new NextResponse(storefrontMaintenanceHtml, {
      status: 503,
      headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
    });
  }
  if (request.nextUrl.searchParams.get("intro") !== "1") {
    return NextResponse.next();
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(FORCE_INTRO_HEADER, "1");

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
