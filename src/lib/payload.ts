import type { Payload } from "gaze-heatmap";

export const MAX_BYTES = 128 * 1024;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const number = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KINDS = ["heading", "text", "media", "other"];

/** Anyone can post here, so take nothing on trust. Returns null unless every field is right. */
export function parsePayload(raw: string): Payload | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data) || !isObject(data.session)) return null;
  const { site, session: s, path, layout, looks } = data;
  if (!text(site, 40) || !text(path, 300) || !path.startsWith("/")) return null;
  if (!text(s.id, 36) || !UUID.test(s.id) || (s.source !== "webcam" && s.source !== "pointer")) return null;
  if (!number(s.errorPx, 0, 5000) || !number(s.vw, 1, 20000) || !number(s.vh, 1, 20000)) return null;
  if (!Array.isArray(looks) || looks.length > 200) return null;
  for (const l of looks) {
    if (!isObject(l) || !text(l.area, 80) || !number(l.u, 0, 1) || !number(l.v, 0, 1) || !number(l.ms, 0, 2000)) return null;
  }
  if (layout !== undefined) {
    if (!isObject(layout) || !number(layout.w, 1, 20000) || !number(layout.h, 1, 200000)) return null;
    if (!Array.isArray(layout.areas) || layout.areas.length > 300) return null;
    for (const a of layout.areas) {
      if (!isObject(a) || !text(a.id, 80) || !text(a.label, 80) || !KINDS.includes(a.kind as string)) return null;
      if (![a.x, a.y].every((n) => number(n, -20000, 200000)) || ![a.w, a.h].every((n) => number(n, 1, 200000))) return null;
    }
  }
  // Safe to assert: every field was checked above.
  return data as unknown as Payload;
}

/** Whether a page at `origin` may send looks for a site registered to `registered`. */
export function originAllowed(origin: string | null, registered: string | null, self: string | null): boolean {
  if (!origin) return false;
  try {
    const host = new URL(origin).host;
    return registered === null ? host === self : host === registered || host === `www.${registered}`;
  } catch {
    return false;
  }
}

/** "https://www.example.com/blog" and "example.com" both mean example.com. */
export function parseHost(input: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    const host = url.host.replace(/^www\./, "");
    return /^localhost(:\d+)?$/.test(host) || host.includes(".") ? host : null;
  } catch {
    return null;
  }
}
