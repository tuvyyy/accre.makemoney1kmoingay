import { getOrderAuthorization } from "@/lib/auth/order-access";
import { getPublicOrderByCode } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const authorization = await getOrderAuthorization(request, undefined, code);
  const initialOrder = await getPublicOrderByCode(code, authorization);

  if (!initialOrder) {
    return new Response("Not found", { status: 404 });
  }

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  let checking = false;
  let lastUpdatedAt = "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enqueue = (value: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(value));
        } catch {
          closed = true;
          if (timer) clearInterval(timer);
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        if (timer) clearInterval(timer);
        try {
          controller.close();
        } catch {
          // The browser may have already closed the connection.
        }
      };

      request.signal.addEventListener("abort", close, { once: true });
      enqueue("retry: 2000\n\n");

      const check = async () => {
        if (closed || checking) return;
        checking = true;
        try {
          const order = await getPublicOrderByCode(code, authorization);
          if (!order) {
            close();
            return;
          }

          if (order.updated_at !== lastUpdatedAt) {
            lastUpdatedAt = order.updated_at;
            enqueue(`data: ${JSON.stringify(order)}\n\n`);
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
      timer = setInterval(check, 2000);
    },
    cancel() {
      closed = true;
      if (timer) clearInterval(timer);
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
