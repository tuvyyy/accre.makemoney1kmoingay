import { NextResponse } from "next/server";
import { database } from "@/lib/database";

export async function GET() {
  try {
    const [result] = await database()<{
      reachable: number;
      runtime_role: boolean;
    }[]>`
      select 1 as reachable,
        current_user = 'botacc_runtime_login'
          and session_user = 'botacc_runtime_login'
          and pg_has_role(current_user, 'app_runtime', 'member') as runtime_role
    `;

    return NextResponse.json(
      {
        ok: result?.reachable === 1 && result.runtime_role,
        database: result?.reachable === 1 ? "reachable" : "unavailable",
        runtimeRole: result?.runtime_role === true,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, database: "unavailable", runtimeRole: false },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
