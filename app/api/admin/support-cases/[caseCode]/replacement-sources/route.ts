import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { searchReplacementSourceProducts } from "@/lib/db/support-cases";

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "support.read" });
  if (authError) return authError;
  const params = new URL(request.url).searchParams;
  const query = params.get("q")?.trim().slice(0, 100) ?? "";
  const providerId = params.get("provider_id")?.trim() || null;
  const data = await searchReplacementSourceProducts({ query, providerId, limit: 20 });
  return NextResponse.json({ ok: true, data });
}
