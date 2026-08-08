import { NextResponse, type NextRequest } from "next/server";

const FORCE_INTRO_HEADER = "x-acc-re-force-intro";

export function proxy(request: NextRequest) {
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
  matcher: [
    "/",
    "/products",
    "/login",
    "/register",
    "/forgot-password",
    "/account/:path*",
    "/checkout/:path*",
    "/order/:path*",
    "/product/:path*",
  ],
};
