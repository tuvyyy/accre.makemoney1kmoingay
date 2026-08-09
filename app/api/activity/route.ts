import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { clientAddress, enforceRequestBodyLimit, enforceSameOrigin } from "@/lib/security/request";
import { parseClientActivityBody, resolveActiveProductId, writeActivityEvent } from "@/lib/tracking/events";
import { hasTrackingSchema } from "@/lib/tracking/schema";
import { applyTrackingCookies, resolveTrackingContext } from "@/lib/tracking/visitor";

export const runtime = "nodejs";

const PRODUCT_EVENTS = new Set(["PRODUCT_VIEW", "BUY_CLICK", "CHECKOUT_VIEW", "CHECKOUT_STARTED"]);

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 4 * 1024) ?? enforceSameOrigin(request);
  if (blocked) return blocked;
  if (!await hasTrackingSchema()) return new NextResponse(null, { status: 204 });

  const parsed = parseClientActivityBody(await request.json().catch(() => null));
  if (!parsed) return NextResponse.json({ ok: false, message: "Invalid activity event" }, { status: 400 });

  const rateLimit = await consumeRateLimit({
    scope: "activity",
    subject: clientAddress(request),
    limit: 120,
    windowSeconds: 60,
    blockSeconds: 120,
  });
  if (!rateLimit.allowed) return new NextResponse(null, { status: 429 });

  let shopProductId: string | null = null;
  if (PRODUCT_EVENTS.has(parsed.eventType) && !parsed.productSlug) {
    return NextResponse.json({ ok: false, message: "Product is required" }, { status: 400 });
  }
  if (parsed.productSlug) shopProductId = await resolveActiveProductId(parsed.productSlug);
  if (PRODUCT_EVENTS.has(parsed.eventType) && parsed.productSlug && !shopProductId) {
    return NextResponse.json({ ok: false, message: "Unknown product" }, { status: 400 });
  }

  const customer = await getCustomerSession();
  const resolved = await resolveTrackingContext(request, {
    customerId: customer?.customer_id ?? null,
    landingPath: parsed.path,
  });

  await writeActivityEvent({
    context: resolved.context,
    eventType: parsed.eventType,
    path: parsed.path,
    shopProductId,
    metadata: parsed.metadata,
  });

  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  applyTrackingCookies(response, resolved);
  return response;
}
