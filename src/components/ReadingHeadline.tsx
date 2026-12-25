"use client";

import { drawHeat, type HeatPoint, type Ramp } from "gaze-heatmap";
import { useEffect, useRef } from "react";

// Stops at a mid green, so white words stay easy to read on top.
const RAMP: Ramp = [[27, 102, 76, 0], [27, 102, 76, 0.85], [38, 128, 94, 0.95]];
const FADE_MS = 5000;

/** A headline that heats up where it's read: first by itself, word by word, then by your pointer. */
export function ReadingHeadline({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = box.current!;
    const cv = canvas.current!;
    const words = [...el.querySelectorAll<HTMLElement>("span")];
    let trail: (HeatPoint & { t: number })[] = [];
    let frame = 0;

    const add = (clientX: number, clientY: number, weight: number) => {
      const r = cv.getBoundingClientRect();
      trail.push({ x: clientX - r.left, y: clientY - r.top, weight, t: performance.now() });
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const paint = (points: HeatPoint[]) =>
      drawHeat(cv, points, { w: cv.clientWidth, h: cv.clientHeight, radius: Math.max(56, el.clientWidth / 13), ramp: RAMP, max: 5 });
    const draw = () => {
      const now = performance.now();
      trail = trail.filter((p) => now - p.t < FADE_MS);
      paint(trail.map((p) => ({ ...p, weight: p.weight * (1 - (now - p.t) / FADE_MS) })));
      frame = trail.length ? requestAnimationFrame(draw) : 0;
    };
    const look = (word: HTMLElement, weight: number) => {
      const r = word.getBoundingClientRect();
      // Eyes land a little left of a word's middle.
      add(r.left + r.width * 0.42, r.top + r.height / 2, weight);
    };

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      words.forEach((w) => look(w, 3));
      cancelAnimationFrame(frame);
      paint(trail);
      return;
    }
    const timers = words.map((w, i) => setTimeout(() => look(w, 5), 500 + i * 260));
    let last = 0;
    const move = (e: PointerEvent) => {
      const now = performance.now();
      if (now - last < 40) return;
      last = now;
      add(e.clientX, e.clientY, 0.8);
    };
    const hero = el.closest("section")!;
    hero.addEventListener("pointermove", move);
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
      hero.removeEventListener("pointermove", move);
    };
  }, []);

  return (
    <div className="headline" ref={box}>
      <canvas ref={canvas} aria-hidden="true" />
      <h1>{text.split(" ").map((word, i) => <span key={i}>{i ? " " : ""}{word}</span>)}</h1>
    </div>
  );
}
