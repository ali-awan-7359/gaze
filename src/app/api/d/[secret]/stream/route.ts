import { cursor, parseView, siteBySecret, summary } from "@/lib/store";

export const maxDuration = 60;
const POLL_MS = 1000;
/** Hang up a little before the host would. The browser reconnects by itself. */
const LIFE_MS = 55_000;

/** Sends the whole summary each time something new arrives, as server-sent events. */
export async function GET(request: Request, { params }: { params: Promise<{ secret: string }> }) {
  const site = await siteBySecret((await params).secret);
  if (!site) return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const view = parseView(query);
  const encoder = new TextEncoder();
  let last = request.headers.get("last-event-id") ?? query.get("since") ?? "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const end = Date.now() + LIFE_MS;
      try {
        controller.enqueue(encoder.encode("retry: 1000\n\n"));
        while (!request.signal.aborted && Date.now() < end) {
          const now = await cursor(site.id);
          if (now !== last) {
            const data = await summary(site.id, view);
            last = data.cursor;
            controller.enqueue(encoder.encode(`id: ${last}\ndata: ${JSON.stringify(data)}\n\n`));
          }
          await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        }
        if (!request.signal.aborted) controller.close();
      } catch (error) {
        if (!request.signal.aborted) controller.error(error);
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
