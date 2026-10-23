import { NextResponse } from "next/server";
import { withDatabaseReadRetry } from "@/lib/database";

export async function GET() {
  try {
    const [result] = await withDatabaseReadRetry((sql) => sql<{
      reachable: number;
      runtime_role: boolean;
    }[]>`
      select 1 as reachable,
        current_user = session_user
          and current_user ~ '^botacc_runtime_login(_[a-z0-9_]+)?$'
          and pg_has_role(current_user, 'app_runtime', 'member') as runtime_role
    `);

    return NextResponse.json(
      {
        ok: result?.reachable === 1 && result.runtime_role,
        database: result?.reachable === 1 ? "reachable" : "unavailable",
        runtimeRole: result?.runtime_role === true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const code = typeof (error as { code?: unknown })?.code === "string"
      ? (error as { code: string }).code
      : "UNKNOWN";
    console.error("Database health check failed", { code });
    return NextResponse.json(
      { ok: false, database: "unavailable", runtimeRole: false },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
