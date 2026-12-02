import { getDemoSession } from "@/server/modules/auth/session";
import { listSince } from "@/server/modules/notifications/store";

export const dynamic = "force-dynamic";
// Serverless functions cannot hold a connection forever. The stream polls the
// database for new rows and closes itself well before the platform limit; the
// browser's EventSource reconnects automatically and resumes from the
// Last-Event-ID, so nothing is missed in between.
export const maxDuration = 60;

const POLL_MS = 3_000;
const MAX_STREAM_MS = 50_000;

export async function GET(req: Request) {
  const session = await getDemoSession();

  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const lastEventId = Number(req.headers.get("last-event-id"));
  let since = new Date(
    Number.isFinite(lastEventId) && lastEventId > 0 ? lastEventId : Date.now(),
  );

  const encoder = new TextEncoder();
  const startedAt = Date.now();
  let closed = false;
  let wakeSleep: (() => void) | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        wakeSleep?.();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      const safeEnqueue = (chunk: string): boolean => {
        if (closed || req.signal.aborted) {
          close();
          return false;
        }
        try {
          controller.enqueue(encoder.encode(chunk));
          return true;
        } catch {
          close();
          return false;
        }
      };

      req.signal.addEventListener("abort", close, { once: true });

      if (!safeEnqueue("retry: 3000\n\n")) return;

      while (!closed && Date.now() - startedAt < MAX_STREAM_MS) {
        try {
          const fresh = await listSince(session.role, since, session.restaurantId);
          if (closed) break;

          for (const notification of fresh) {
            const at = new Date(notification.createdAt);
            // Postgres keeps microseconds, JS only milliseconds: step past this
            // row, otherwise it is re-sent on every poll (repeat sounds/popups).
            if (at.getTime() >= since.getTime()) since = new Date(at.getTime() + 1);
            if (
              !safeEnqueue(
                `id: ${at.getTime()}\ndata: ${JSON.stringify(notification)}\n\n`,
              )
            ) {
              break;
            }
          }

          if (!closed && fresh.length === 0) {
            safeEnqueue(": ping\n\n");
          }
        } catch (error) {
          if (!closed && !req.signal.aborted) {
            console.error("[notifications:stream] poll failed", error);
          }
        }

        if (closed) break;

        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            wakeSleep = null;
            resolve();
          }, POLL_MS);
          wakeSleep = () => {
            clearTimeout(timer);
            wakeSleep = null;
            resolve();
          };
        });
      }

      close();
    },
    cancel() {
      closed = true;
      wakeSleep?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}