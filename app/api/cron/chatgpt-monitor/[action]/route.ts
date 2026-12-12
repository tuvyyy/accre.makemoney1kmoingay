import { NextResponse } from "next/server";
import { claimMonitorJob, finishMonitorJob, monitorHeartbeat } from "@/lib/chatgpt-monitor/service";
import { parseFinishBody, parseHeartbeatBody } from "@/lib/chatgpt-monitor/remote-protocol";
import { MONITOR_ACTIONS, validMonitorSignature, type MonitorAction } from "@/lib/chatgpt-monitor/worker-auth";
import { enforceRequestBodyLimit } from "@/lib/security/request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Lets the browser worker run on a machine without DATABASE_URL or encryption
// keys. Every request carries an HMAC over the action, timestamp and body.
const MAX_BODY_BYTES = 3 * 1024 * 1024;
const headers = { "Cache-Control": "no-store" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });

export async function POST(request: Request, props: { params: Promise<{ action: string }> }) {
  const { action } = await props.params;
  if (!(MONITOR_ACTIONS as readonly string[]).includes(action)) return reply({ ok: false }, 404);
  const secret = process.env.CHATGPT_MONITOR_WORKER_SECRET ?? "";
  if (!secret) return reply({ ok: false, error: "NOT_CONFIGURED" }, 503);
  const tooLarge = enforceRequestBodyLimit(request, MAX_BODY_BYTES);
  if (tooLarge) return tooLarge;
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return reply({ ok: false }, 413);
  if (!validMonitorSignature(request.headers, secret, action as MonitorAction, raw)) return reply({ ok: false }, 401);
  let body: unknown = null;
  try { body = raw ? JSON.parse(raw) : {}; } catch { return reply({ ok: false }, 400); }
  try {
    if (action === "claim") return reply({ ok: true, job: await claimMonitorJob() });
    if (action === "finish") {
      const parsed = parseFinishBody(body);
      if (!parsed) return reply({ ok: false }, 400);
      return reply({ ok: true, saved: await finishMonitorJob(parsed.job, parsed.result) });
    }
    const beat = parseHeartbeatBody(body);
    if (!beat) return reply({ ok: false }, 400);
    await monitorHeartbeat(beat.id, beat.status);
    return reply({ ok: true });
  } catch {
    // Never echo driver errors: parameters can include credentials or sessions.
    return reply({ ok: false, error: "UNAVAILABLE" }, 503);
  }
}
