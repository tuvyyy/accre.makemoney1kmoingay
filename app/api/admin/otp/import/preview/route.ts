import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { previewAccountImport } from "@/lib/otp/import-service";
import { enforceRequestBodyLimit } from "@/lib/security/request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 10 * 1024 * 1024)
    ?? await requireAdminApi(request, { permission: "dashboard.read", mutation: true });
  if (blocked) return blocked;

  try {
    const body = await request.json();
    const { csvText } = body;

    if (!csvText || typeof csvText !== "string") {
      return NextResponse.json({ ok: false, message: "Dữ liệu CSV không hợp lệ" }, { status: 400 });
    }

    const preview = await previewAccountImport(csvText);
    return NextResponse.json({ ok: true, preview });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Preview failed" },
      { status: 400 },
    );
  }
}
