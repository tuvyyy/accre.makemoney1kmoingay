import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAdminSession } from "@/lib/auth/session";
import { commitAccountImport } from "@/lib/otp/import-service";
import { enforceRequestBodyLimit, clientAddress } from "@/lib/security/request";
import { writeAuditLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 10 * 1024 * 1024)
    ?? await requireAdminApi(request, { permission: "dashboard.read", mutation: true });
  if (blocked) return blocked;

  const session = await getAdminSession();
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");

  try {
    const body = await request.json();
    const { csvText, overwriteDuplicates } = body;

    if (!csvText || typeof csvText !== "string") {
      return NextResponse.json({ ok: false, message: "Dữ liệu CSV không hợp lệ" }, { status: 400 });
    }

    const result = await commitAccountImport(csvText, {
      overwriteDuplicates: Boolean(overwriteDuplicates),
    });

    await writeAuditLog({
      eventType: "ACCOUNTS_BULK_IMPORTED",
      actorType: "ADMIN",
      actorId: session?.adminId ?? null,
      outcome: "SUCCESS",
      ip,
      userAgent,
      metadata: {
        total: result.total,
        imported: result.imported,
        skipped: result.skipped,
        invalid: result.invalid,
      },
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Import commit failed" },
      { status: 500 },
    );
  }
}
