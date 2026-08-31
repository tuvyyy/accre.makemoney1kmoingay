import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { getManagedAdminSettings, updateManagedAdminSettings } from "@/lib/db/admin-settings";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";
import { validateAdminSettingsInput } from "@/lib/validations/admin-settings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const blocked = await requireAdminApi(request, { permission: "settings.read" });
  if (blocked) return blocked;
  return NextResponse.json({ ok: true, data: await getManagedAdminSettings() });
}

export async function PATCH(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 8 * 1024)
    ?? await requireAdminApi(request, { permission: "settings.write", mutation: true, reauth: true });
  if (blocked) return blocked;

  const validation = validateAdminSettingsInput(await request.json().catch(() => null));
  if (!validation.ok) {
    return NextResponse.json({ ok: false, message: validation.message, errors: validation.errors }, { status: 400 });
  }

  const session = await getAdminSession();
  if (!session) return NextResponse.json({ ok: false, message: "Phiên đăng nhập đã hết hạn." }, { status: 401 });
  const result = await updateManagedAdminSettings(validation.data, {
    actorId: session.adminId,
    authSessionId: session.sessionId,
    ip: clientAddress(request),
    userAgent: request.headers.get("user-agent"),
  });
  return NextResponse.json({ ok: true, data: result.settings, changed_fields: result.changedFields });
}
