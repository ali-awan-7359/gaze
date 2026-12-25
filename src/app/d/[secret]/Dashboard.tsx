"use client";

import { AreaTable, type Row } from "@/components/AreaTable";
import { duration } from "@/lib/format";
import type { Site, Summary } from "@/lib/store";
import { drawHeat } from "gaze-heatmap";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Snippet } from "@/components/Snippet";

export function Dashboard({ secret, site, initial, query }: { secret: string; site: Site; initial: Summary; query: string }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [live, setLive] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(query);
    q.set("since", initial.cursor);
    const events = new EventSource(`/api/d/${encodeURIComponent(secret)}/stream?${q}`);
    events.onopen = () => setLive(true);
    events.onerror = () => setLive(false);
    events.onmessage = (e) => setData(JSON.parse(e.data));
    return () => events.close();
  }, [secret, query, initial.cursor]);

  const { view, layout, pages } = data;
  const rows = useMemo<Row[]>(() => {
    const seen = new Map(data.areas.map((a) => [a.area, a]));
    const known = (layout?.areas ?? []).map((a) => ({ id: a.id, label: a.label, ms: seen.get(a.id)?.ms ?? 0, readers: seen.get(a.id)?.readers ?? 0 }));
    return known.sort((a, b) => b.ms - a.ms);
  }, [data.areas, layout]);

  const go = (change: Record<string, string>) => {
    if (!view) return;
    const q = new URLSearchParams({ path: view.path, screen: view.wide ? "wide" : "narrow", source: view.source, ...change });
    router.push(`/d/${encodeURIComponent(secret)}?${q}`, { scroll: false });
  };
  const paths = [...new Set([...pages.map((p) => p.path), ...(view ? [view.path] : [])])];
  const count = (wide: boolean, source: string) => pages.find((p) => p.path === view?.path && p.wide === wide && p.source === source)?.readers ?? 0;

  return (
    <>
      <section className="black">
        <div className="wrap dash-head">
          <h1>{site.name}</h1>
          <p className="soft live" data-off={live ? undefined : ""} role="status">{live ? "Live. New reading shows up here as it happens." : "Connecting"}</p>
          {view && (
            <div className="filters">
              <label>Page
                <select value={view.path} onChange={(e) => go({ path: e.target.value })}>{paths.map((p) => <option key={p}>{p}</option>)}</select>
              </label>
              <label>Screen
                <select value={view.wide ? "wide" : "narrow"} onChange={(e) => go({ screen: e.target.value })}>
                  <option value="wide">Computer ({count(true, view.source)})</option>
                  <option value="narrow">Phone ({count(false, view.source)})</option>
                </select>
              </label>
              <label>Measured with
                <select value={view.source} onChange={(e) => go({ source: e.target.value })}>
                  <option value="webcam">Webcam ({count(view.wide, "webcam")})</option>
                  <option value="pointer">Mouse ({count(view.wide, "pointer")})</option>
                </select>
              </label>
            </div>
          )}
        </div>
      </section>
      <section className="white">
        <div className="wrap">
          {!view || !layout || !data.readers ? (
            <div className="band stack">
              <h2>{view ? "Nobody here yet" : "No readers yet"}</h2>
              {view ? <p>Try another screen or way of measuring above.</p> : site.id === "demo" ? (
                <><p>Be the first. Your heatmap will appear here while you read.</p><p><Link className="button" href="/try">Try it on yourself</Link></p></>
              ) : (
                <><p>Add this to a page on {site.origin}. Results appear here as soon as someone takes part.</p><Snippet id={site.id} /></>
              )}
            </div>
          ) : (
            <>
              <dl className="facts">
                <div><dt>{data.readers === 1 ? "Reader" : "Readers"}</dt><dd>{data.readers}</dd></div>
                <div><dt>Average time reading</dt><dd>{duration(rows.reduce((t, r) => t + r.ms, 0) / data.readers)}</dd></div>
                {view.source === "webcam" && <div><dt>Typical error</dt><dd>{data.medianError} px</dd></div>}
              </dl>
              <div className="dash">
                <PageMap data={data} rows={rows} active={active} onActive={setActive} />
                <AreaTable caption="Most read first" rows={rows} total={data.readers} active={active} onActive={setActive} />
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}

/** The page redrawn from its layout, with the heat on top. Nobody's screen is ever captured. */
function PageMap({ data, rows, active, onActive }: { data: Summary; rows: Row[]; active: string | null; onActive: (id: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = data.layout!;
  const { cells, medianError } = data;

  useEffect(() => {
    const at = new Map(layout.areas.map((a) => [a.id, a]));
    const points = cells.flatMap((c) => {
      const a = at.get(c.area);
      return a ? [{ x: a.x + c.u * a.w, y: a.y + c.v * a.h, weight: c.ms }] : [];
    });
    drawHeat(canvas.current!, points, { w: layout.w, h: layout.h, radius: Math.max(70, medianError) });
  }, [layout, cells, medianError]);

  const on = layout.areas.find((a) => a.id === active);
  const row = rows.find((r) => r.id === active);
  const x = (v: number) => `${(v / layout.w) * 100}%`;
  const y = (v: number) => `${(v / layout.h) * 100}%`;
  return (
    <figure>
      <div className="map" style={{ aspectRatio: `${layout.w} / ${layout.h}` }} role="img" aria-label="Heatmap of the page. The table has the same results.">
        {layout.areas.map((a) => (
          <div
            key={a.id}
            className="block"
            data-kind={a.kind}
            data-on={a.id === active ? "" : undefined}
            style={{ left: x(a.x), top: y(a.y), width: x(a.w), height: y(a.h), fontSize: `${(Math.min(44, a.h * 0.8) / layout.w) * 100}cqw` }}
            onPointerEnter={() => onActive(a.id)}
            onPointerLeave={() => onActive(null)}
          >
            {a.kind === "heading" && a.label}
          </div>
        ))}
        <canvas ref={canvas} />
        {on && row && (
          <div className="tip" style={{ left: `min(${x(Math.max(0, on.x))}, calc(100% - 240px))`, ...(on.y + on.h > layout.h * 0.85 ? { bottom: `calc(${y(layout.h - on.y)} + 6px)` } : { top: `calc(${y(on.y + on.h)} + 6px)` }) }}>
            <strong>{row.label}</strong><br />{duration(row.ms)}, seen by {row.readers} of {data.readers}
          </div>
        )}
      </div>
      <figcaption className="soft" style={{ marginTop: 12, fontSize: 15 }}>Darker means more time. Drawn from the page&rsquo;s layout, not from anyone&rsquo;s screen.</figcaption>
    </figure>
  );
}
