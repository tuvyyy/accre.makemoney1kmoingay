import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { getCustomerSession } from "@/lib/auth/session";

export const ORDER_ACCESS_COOKIE = process.env.NODE_ENV === "production" ? "__Host-order_access" : "order_access";

export function orderAccessCookieName(orderCode: string) {
  const suffix = createHash("sha256").update(orderCode).digest("hex").slice(0, 16);
  return `${ORDER_ACCESS_COOKIE}_${suffix}`;
}

export async function getOrderAuthorization(
  request?: Request,
  explicitToken?: string | null,
  orderCode?: string,
) {
  const customer = await getCustomerSession();
  const cookieStore = await cookies();
  const scopedCookieToken = orderCode
    ? cookieStore.get(orderAccessCookieName(orderCode))?.value ?? null
    : null;
  const legacyCookieToken = cookieStore.get(ORDER_ACCESS_COOKIE)?.value ?? null;
  const headerToken = request?.headers.get("x-order-access-token") ?? null;
  const queryToken = request ? new URL(request.url).searchParams.get("access") : null;
  return {
    customerId: customer?.customer_id ?? null,
    accessToken:
      explicitToken || headerToken || queryToken || scopedCookieToken || legacyCookieToken,
  };
}
