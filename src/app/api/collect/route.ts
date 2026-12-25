import { NoDatabase } from "@/lib/db";
import { MAX_BYTES, parsePayload } from "@/lib/payload";
import { save, type Saved } from "@/lib/store";

const STATUS: Record<Saved, number> = { ok: 204, "unknown-site": 404, "wrong-origin": 403, "wrong-session": 409, full: 429 };

const reply = (status: number, error?: string) =>
  new Response(error ? JSON.stringify({ error }) : null, {
    status,
    headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
  });

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return reply(413, "too-big");
  const raw = await request.text();
  if (raw.length > MAX_BYTES) return reply(413, "too-big");
  const payload = parsePayload(raw);
  if (!payload) return reply(400, "bad-payload");
  try {
    const saved = await save(payload, request.headers.get("origin"), request.headers.get("host"));
    return reply(STATUS[saved], saved === "ok" ? undefined : saved);
  } catch (error) {
    if (error instanceof NoDatabase) return reply(503, "no-database");
    throw error;
  }
}
