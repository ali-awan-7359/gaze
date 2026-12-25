"use client";

import { AreaTable, type Row } from "@/components/AreaTable";
import { drawHeat, type Gaze, type HeatPoint, type Source } from "gaze-heatmap";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Article } from "./Article";

interface Result {
  source: Source;
  errorPx: number | null;
  points: HeatPoint[];
  rows: Row[];
}

type State = { step: "idle" | "starting" | "reading" } | { step: "done"; result: Result };

export function TryIt() {
  const [state, setState] = useState<State>({ step: "idle" });
  const [saveFailed, setSaveFailed] = useState(false);
  const [showDot, setShowDot] = useState(false);
  const article = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const report = useRef<HTMLHeadingElement>(null);
  const gaze = useRef<Gaze | null>(null);
  const alive = useRef(true);
  const result = state.step === "done" ? state.result : null;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      gaze.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!result) return;
    report.current?.focus({ preventScroll: true });
    report.current?.closest("section")?.scrollIntoView();
    const paint = () => {
      const { clientWidth: w, clientHeight: h } = article.current!;
      // Looks are kept as fractions of the article, so the map still fits after a resize.
      const points = result.points.map((p) => ({ x: p.x * w, y: p.y * h, weight: p.weight }));
      drawHeat(canvas.current!, points, { w, h, radius: Math.max(70, result.errorPx ?? 0) });
    };
    paint();
    addEventListener("resize", paint);
    return () => removeEventListener("resize", paint);
  }, [result]);

  async function start(source: Source) {
    setState({ step: "starting" });
    setSaveFailed(false);
    const points: HeatPoint[] = [];
    const time = new Map<string, number>();
    const { startGaze } = await import("gaze-heatmap");
    let errorPx: number | null = null;
    const session = await startGaze({
      site: "demo",
      source,
      onPoint: (p) => {
        if (dot.current) dot.current.style.transform = `translate(${p.x}px, ${p.y}px)`;
      },
      onLook: (fixation, looks) => {
        const box = article.current!.getBoundingClientRect();
        points.push({
          x: (fixation.x - box.left - scrollX) / box.width,
          y: (fixation.y - box.top - scrollY) / box.height,
          weight: fixation.ms,
        });
        for (const l of looks) time.set(l.area, (time.get(l.area) ?? 0) + l.ms);
      },
      onError: () => setSaveFailed(true),
      onStop: () => {
        if (!alive.current) return;
        const names = [...article.current!.querySelectorAll<HTMLElement>("[data-gaze]")].map((el) => el.dataset.gaze!);
        const rows = names.map((name) => ({ id: name, label: name, ms: time.get(name) ?? 0 })).sort((a, b) => b.ms - a.ms);
        setShowDot(false);
        setState({ step: "done", result: { source, errorPx, points, rows } });
      },
    });
    gaze.current = session;
    if (!alive.current) return session?.stop();
    if (!session) return setState({ step: "idle" });
    errorPx = session.accuracy?.errorPx ?? null;
    setState({ step: "reading" });
    article.current?.scrollIntoView();
  }

  const choices = (webcam: string) => (
    <div className="actions">
      <button className="button" disabled={state.step !== "idle" && !result} onClick={() => start("webcam")}>{webcam}</button>
      <button className="quiet" disabled={state.step !== "idle" && !result} onClick={() => start("pointer")}>No webcam? Use your mouse</button>
    </div>
  );

  return (
    <>
      {result ? (
        <section className="black" data-gaze-ignore="">
          <div className="wrap report">
            <div className="stack">
              <h2 ref={report} tabIndex={-1}>{headline(result)}</h2>
              <p className="soft">
                {result.source === "webcam"
                  ? `In the four test dots, Gaze was off by about ${result.errorPx} pixels. The heatmap below is blurred to match.`
                  : "This followed your mouse, so it shows where you pointed. Try it with a webcam to see where you looked."}
              </p>
              <p className="soft">Scroll down to see the heatmap on the article.</p>
              {saveFailed && <p role="status">Your reading couldn&rsquo;t be added to the live results, so it&rsquo;s only shown here.</p>}
              {choices("Read it again")}
              {!saveFailed && <p><Link href={`/d/demo?path=%2Ftry&source=${result.source}`}>Compare with everyone else</Link></p>}
            </div>
            <AreaTable caption="Where your time went" rows={result.rows} />
          </div>
        </section>
      ) : (
        <section className="black" data-gaze-ignore="">
          <div className="wrap try-intro">
            <h1>Read this. Then see how you read it.</h1>
            <p className="lead">
              Follow a few dots so Gaze can learn your eyes, then read the short article below. Press stop when you&rsquo;re done and
              your own heatmap appears on top of it.
            </p>
            {choices("Use my webcam")}
          </div>
        </section>
      )}
      <section className="white article" ref={article}>
        <Article />
        {result && <canvas className="article-heat" ref={canvas} role="img" aria-label="Heatmap of where you looked. The table above has the same results." />}
        {state.step === "reading" && (
          <div className="article-body" data-gaze-ignore="" style={{ paddingTop: 0 }}>
            <div className="actions" style={{ marginTop: 0 }}>
              <button className="button" onClick={() => gaze.current?.stop()}>Show my heatmap</button>
              <button className="quiet" aria-pressed={showDot} onClick={() => setShowDot(!showDot)}>{showDot ? "Hide" : "Show"} where it thinks I&rsquo;m looking</button>
            </div>
          </div>
        )}
      </section>
      {showDot && <div className="eye-dot" ref={dot} aria-hidden="true" />}
    </>
  );
}

function headline({ rows }: Result): string {
  const total = rows.reduce((t, r) => t + r.ms, 0);
  if (total < 1000) return "That was too quick to say much";
  const share = Math.round((rows[0].ms / total) * 100);
  return `“${rows[0].label}” held you longest, with ${share}% of your time`;
}
