import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { clientAddress } from "@/lib/security/request";
import { revealProductInventoryItem } from "@/lib/services/product-inventory-service";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, route: { params: Promise<{ id: string; itemId: string }> }) {
  const blocked = await requireAdminApi(request, { permission: "catalog.write", mutation: true, reauth: true });
  if (blocked) return blocked;
  const { id, itemId } = await route.params;
  if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(itemId)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  try {
    const data = await revealProductInventoryItem({
      shopProductId: id,
      inventoryItemId: itemId,
      adminId: session.adminId,
      authSessionId: session.sessionId,
      ip: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.json({ ok: true, data }, {
      headers: { "Cache-Control": "no-store, max-age=0, must-revalidate", Pragma: "no-cache" },
    });
  } catch {
    return NextResponse.json({ ok: false, message: "Không thể đọc mục kho" }, {
      status: 404,
      headers: { "Cache-Control": "no-store, max-age=0, must-revalidate", Pragma: "no-cache" },
    });
  }
}
