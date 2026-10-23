import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { MonitorInputError } from "@/lib/chatgpt-monitor/import";
import { importMonitorCredentials, listMonitorSummaries, queueMonitorChecks, setMonitorEnabled } from "@/lib/chatgpt-monitor/service";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const blocked = await requireAdminApi(request, { permission: "dashboard.read" });
  if (blocked) return blocked;
  const ids = new URL(request.url).searchParams.get("ids")?.split(",").filter(Boolean) || [];
  if (ids.length > 100 || ids.some((id) => !UUID.test(id))) return NextResponse.json({ message: "Danh sách không hợp lệ." }, { status: 400 });
  try {
    return NextResponse.json(await listMonitorSummaries(ids), { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ message: "Chưa tải được trạng thái kiểm tra. Thử lại sau." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const blocked = enforceRequestBodyLimit(request, 300 * 1024)
    ?? await requireAdminApi(request, { permission: "catalog.write", mutation: true });
  if (blocked) return blocked;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 300 * 1024) return NextResponse.json({ message: "Danh sách quá lớn." }, { status: 413 });
    const body = JSON.parse(raw);
    if (body.action === "import") return NextResponse.json({ ok: true, ...await importMonitorCredentials(body.credentials) });
    if (body.action === "check") return NextResponse.json({ ok: true, queued: await queueMonitorChecks() });
    if (body.action === "enabled" && UUID.test(body.accountId) && typeof body.enabled === "boolean") {
      await setMonitorEnabled(body.accountId, body.enabled);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ message: "Thao tác không hợp lệ." }, { status: 400 });
  } catch (error) {
    if (error instanceof MonitorInputError) return NextResponse.json({ message: error.message }, { status: 400 });
    if (error instanceof SyntaxError) return NextResponse.json({ message: "Dữ liệu không hợp lệ." }, { status: 400 });
    // Never echo database/driver errors: their query parameters can contain credentials.
    return NextResponse.json({ message: "Chưa lưu được danh sách. Vui lòng thử lại." }, { status: 503 });
  }
}
