import { database } from "@/lib/database";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

async function catalogRevision() {
  const [row] = await database()<{ value: unknown }[]>`
    select value from private.settings where key = 'catalog_revision' limit 1
  `;
  return JSON.stringify(row?.value ?? null);
}

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let lifetimeTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let checking = false;
  let lastRevision = "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        if (timer) clearInterval(timer);
        if (lifetimeTimer) clearTimeout(lifetimeTimer);
        try { controller.close(); } catch { /* connection already closed */ }
      };
      const enqueue = (message: string) => {
        if (closed) return false;
        try {
          controller.enqueue(encoder.encode(message));
          return true;
        } catch {
          close();
          return false;
        }
      };
      request.signal.addEventListener("abort", close, { once: true });
      enqueue("retry: 2000\n\n");

      const check = async () => {
        if (closed || checking) return;
        checking = true;
        try {
          const revision = await catalogRevision();
          if (revision !== lastRevision) {
            lastRevision = revision;
            enqueue(`data: ${revision}\n\n`);
          } else {
            enqueue(": keepalive\n\n");
          }
        } catch {
          enqueue(": retry\n\n");
        } finally {
          checking = false;
        }
      };

      await check();
      if (closed) return;
      // Checks must be further apart than the 5s pool idle timeout, so a
      // waiting shopper does not hold a session-pooler connection open.
      timer = setInterval(check, process.env.VERCEL ? 8_000 : 5_000);
      // Recycle the SSE connection so stale dev bundles do not stay attached forever.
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
