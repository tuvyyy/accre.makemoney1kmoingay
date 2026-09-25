import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { createAccount, listAccounts, type AccountStatus } from "@/lib/otp/account-service";
import { enforceRequestBodyLimit } from "@/lib/security/request";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "dashboard.read" });
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || undefined;
  const status = (searchParams.get("status") || "ALL") as AccountStatus | "ALL";
  const page = parseInt(searchParams.get("page") || "1", 10);
  const pageSize = parseInt(searchParams.get("pageSize") || "20", 10);

  const result = await listAccounts({ search, status, page, pageSize });
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 16 * 1024)
    ?? await requireAdminApi(request, { permission: "dashboard.read", mutation: true });
  if (blocked) return blocked;

  try {
    const body = await request.json();
    const { email, totpInput, maxUsers, label, externalId, status } = body;

    if (!email || !totpInput) {
      return NextResponse.json({ ok: false, message: "Email và TOTP Secret là bắt buộc" }, { status: 400 });
    }

    const created = await createAccount({
      email,
      totpInput,
      maxUsers: maxUsers ? Number(maxUsers) : 6,
      label,
      externalId,
      status,
    });

    return NextResponse.json({ ok: true, id: created.id });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Failed to create account" },
      { status: 400 },
    );
  }
}
