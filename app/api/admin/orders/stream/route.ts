import { requireAdminApi } from "@/lib/api-auth";
import { getAdminOrderSummary } from "@/lib/db/admin-summaries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "orders.read" });
  if (authError) return authError;

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let lifetimeTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let checking = false;
  let lastPayload = "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        if (timer) clearInterval(timer);
        if (lifetimeTimer) clearTimeout(lifetimeTimer);
        try { controller.close(); } catch { /* client already disconnected */ }
      };
      const enqueue = (message: string) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(message)); } catch { close(); }
      };
      const check = async () => {
        if (closed || checking) return;
        checking = true;
        try {
          const payload = JSON.stringify(await getAdminOrderSummary());
          if (payload !== lastPayload) {
            lastPayload = payload;
            enqueue(`data: ${payload}\n\n`);
          } else {
            enqueue(": keepalive\n\n");
          }
        } catch {
          enqueue(": retry\n\n");
        } finally {
          checking = false;
        }
      };

      request.signal.addEventListener("abort", close, { once: true });
      enqueue("retry: 2000\n\n");
      await check();
      if (closed) return;
      timer = setInterval(check, process.env.VERCEL ? 30_000 : 5_000);
      lifetimeTimer = setTimeout(close, process.env.VERCEL ? 35_000 : 50_000);
    },
    cancel() {
      closed = true;
      if (timer) clearInterval(timer);
      if (lifetimeTimer) clearTimeout(lifetimeTimer);
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
