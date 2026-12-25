import { NoDatabase } from "@/lib/db";
import { parseHost } from "@/lib/payload";
import { createSite } from "@/lib/store";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const input = body && typeof body === "object" && "origin" in body && typeof body.origin === "string" ? body.origin.trim().slice(0, 200) : "";
  const host = parseHost(input);
  if (!host) return Response.json({ error: "Enter a web address, like example.com" }, { status: 400 });
  try {
    const site = await createSite(host, host);
    if (site === "busy") return Response.json({ error: "Too many new sites this hour. Try again later." }, { status: 429 });
    return Response.json(site, { status: 201 });
  } catch (error) {
    if (error instanceof NoDatabase) return Response.json({ error: "This copy of Gaze has no database yet, so it can't save sites." }, { status: 503 });
    throw error;
  }
}
