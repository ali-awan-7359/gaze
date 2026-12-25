import "server-only";
import type { Area, Payload, Source } from "gaze-heatmap";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { originAllowed } from "./payload";

export interface Site {
  id: string;
  name: string;
  origin: string | null;
}

export interface View {
  path?: string;
  wide?: boolean;
  source?: Source;
}

export interface Summary {
  /** Goes up whenever anything new arrives. */
  cursor: string;
  pages: { path: string; wide: boolean; source: Source; readers: number }[];
  view: { path: string; wide: boolean; source: Source } | null;
  readers: number;
  medianError: number;
  layout: { w: number; h: number; areas: Area[] } | null;
  areas: { area: string; ms: number; readers: number }[];
  cells: { area: string; u: number; v: number; ms: number }[];
}

const MAX_LOOKS_PER_SESSION = 20_000;
const MAX_SITES_PER_HOUR = 30;
/** The heatmap is grouped into this many steps across and down each area. */
const GRID = 12;
/** Less time than this on an area is spill from its neighbour, not someone seeing it. */
const SEEN_MS = 150;

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");

export async function createSite(name: string, origin: string): Promise<{ id: string; secret: string } | "busy"> {
  const query = await db();
  const [{ n }] = await query<{ n: number }>("select count(*)::int as n from sites where created_at > now() - interval '1 hour'");
  if (n >= MAX_SITES_PER_HOUR) return "busy";
  const id = randomBytes(6).toString("hex");
  const secret = randomBytes(18).toString("base64url");
  await query("insert into sites (id, name, origin, secret_hash) values ($1, $2, $3, $4)", [id, name, origin, hash(secret)]);
  return { id, secret };
}

export async function siteBySecret(secret: string): Promise<Site | null> {
  const query = await db();
  return (await query<Site>("select id, name, origin from sites where secret_hash = $1", [hash(secret)]))[0] ?? null;
}

export type Saved = "ok" | "unknown-site" | "wrong-origin" | "wrong-session" | "full";

export async function save(p: Payload, origin: string | null, self: string | null): Promise<Saved> {
  const query = await db();
  const [site] = await query<Site>("select id, name, origin from sites where id = $1", [p.site]);
  if (!site) return "unknown-site";
  if (!originAllowed(origin, site.origin, self)) return "wrong-origin";

  const { id, source, errorPx, vw } = p.session;
  await query(
    "insert into sessions (id, site_id, source, error_px, wide) values ($1, $2, $3, $4, $5) on conflict do nothing",
    [id, site.id, source, Math.round(errorPx), vw >= 720],
  );
  const [session] = await query<{ site_id: string; wide: boolean; n: number }>(
    "select site_id, wide, (select count(*)::int from looks where session_id = sessions.id) as n from sessions where id = $1",
    [id],
  );
  if (session.site_id !== site.id) return "wrong-session";
  if (session.n + p.looks.length > MAX_LOOKS_PER_SESSION) return "full";

  if (p.layout) {
    const { w, h, areas } = p.layout;
    await query(
      `insert into layouts (site_id, path, wide, w, h, areas) values ($1, $2, $3, $4, $5, $6::text::jsonb)
       on conflict (site_id, path, wide) do update set w = excluded.w, h = excluded.h, areas = excluded.areas, updated_at = now()`,
      [site.id, p.path, session.wide, Math.round(w), Math.round(h), JSON.stringify(areas)],
    );
  }
  if (p.looks.length) {
    await query(
      `insert into looks (session_id, path, area, u, v, ms)
       select $1::uuid, $2::text, l.area, l.u, l.v, l.ms
       from jsonb_to_recordset($3::text::jsonb) as l(area text, u real, v real, ms real)`,
      [id, p.path, JSON.stringify(p.looks)],
    );
  }
  return "ok";
}

export async function cursor(siteId: string): Promise<string> {
  const query = await db();
  const [row] = await query<{ c: string }>(
    `select coalesce(max(l.id), 0)::text || '.' || (select coalesce(max(updated_at)::text, '') from layouts where site_id = $1) as c
     from looks l join sessions s on s.id = l.session_id where s.site_id = $1`,
    [siteId],
  );
  return row.c;
}

export async function summary(siteId: string, want: View): Promise<Summary> {
  const query = await db();
  const at = await cursor(siteId);
  const pages = await query<Summary["pages"][number]>(
    `select l.path, s.wide, s.source, count(distinct s.id)::int as readers
     from looks l join sessions s on s.id = l.session_id where s.site_id = $1
     group by 1, 2, 3 order by (s.source = 'webcam') desc, readers desc, l.path`,
    [siteId],
  );
  // The closest page to what was asked for. A filter with nobody in it stays empty, not swapped.
  const guess = pages.find((p) => (!want.path || p.path === want.path) && (want.wide === undefined || p.wide === want.wide) && (!want.source || p.source === want.source))
    ?? pages.find((p) => p.path === want.path) ?? pages[0];
  const empty: Summary = { cursor: at, pages, view: null, readers: 0, medianError: 0, layout: null, areas: [], cells: [] };
  if (!guess) return empty;
  const view = { path: want.path ?? guess.path, wide: want.wide ?? guess.wide, source: want.source ?? guess.source };

  const params = [siteId, view.path, view.wide, view.source];
  const from = "from looks l join sessions s on s.id = l.session_id where s.site_id = $1 and l.path = $2 and s.wide = $3 and s.source = $4";
  const [[stats], [layout], areas, cells] = await Promise.all([
    query<{ readers: number; error: number }>(
      `select count(*)::int as readers, coalesce(percentile_cont(0.5) within group (order by error_px), 0)::float8 as error
       from sessions where id in (select l.session_id ${from})`,
      params,
    ),
    query<NonNullable<Summary["layout"]>>("select w, h, areas from layouts where site_id = $1 and path = $2 and wide = $3", params.slice(0, 3)),
    query<Summary["areas"][number]>(
      `select area, sum(ms)::float8 as ms, (count(*) filter (where ms >= ${SEEN_MS}))::int as readers
       from (select l.area, s.id, sum(l.ms) as ms ${from} group by 1, 2) as each group by 1 order by 2 desc`,
      params,
    ),
    query<Summary["cells"][number]>(
      `select l.area, (floor(least(l.u, 0.999) * ${GRID}) + 0.5)::float8 / ${GRID} as u, (floor(least(l.v, 0.999) * ${GRID}) + 0.5)::float8 / ${GRID} as v,
       sum(l.ms)::float8 as ms ${from} group by 1, 2, 3`,
      params,
    ),
  ]);
  return { ...empty, view, readers: stats.readers, medianError: Math.round(stats.error), layout: layout ?? null, areas, cells };
}

/** Reads the filters out of a dashboard address. */
export function parseView(q: URLSearchParams): View {
  const screen = q.get("screen");
  const source = q.get("source");
  return {
    path: q.get("path") ?? undefined,
    wide: screen === "wide" ? true : screen === "narrow" ? false : undefined,
    source: source === "webcam" || source === "pointer" ? source : undefined,
  };
}
