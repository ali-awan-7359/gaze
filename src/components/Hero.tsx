"use client";

import { drawEye, paintIris } from "@/lib/eye";
import { drawHeat, type HeatPoint, type Ramp } from "gaze-heatmap";
import { useEffect, useRef } from "react";

// Stops at a mid green, so white words stay easy to read on top.
const RAMP: Ramp = [[27, 102, 76, 0], [27, 102, 76, 0.85], [38, 128, 94, 0.95]];
const FADE_MS = 6000;
/** Back to reading by itself once the pointer has been still this long. */
const IDLE_MS = 3500;

/** An eye reads the headline and leaves heat where it lands. Move the pointer and it follows you. */
export function Hero({ text, children }: { text: string; children: React.ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const heat = useRef<HTMLCanvasElement>(null);
  const eye = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const hero = section.current!;
    const cv = heat.current!;
    const ev = eye.current!;
    const words = [...hero.querySelectorAll<HTMLElement>("h1 span")];
    const iris = paintIris(512);
    let trail: (HeatPoint & { t: number })[] = [];
    let target: { x: number; y: number } | null = null;
    const now = { x: 0, y: 0 };
    let frame = 0;

    const size = () => {
      const ratio = Math.min(2, devicePixelRatio);
      ev.width = ev.clientWidth * ratio;
      ev.height = ev.clientHeight * ratio;
    };
    const lookAt = (x: number, y: number, weight: number) => {
      target = { x, y };
      const r = cv.getBoundingClientRect();
      if (y < r.bottom && y > r.top) trail.push({ x: x - r.left, y: y - r.top, weight, t: performance.now() });
    };
    const read = (word: HTMLElement) => {
      const r = word.getBoundingClientRect();
      // Eyes land a little left of a word's middle.
      lookAt(r.left + r.width * 0.42, r.top + r.height / 2, 5);
    };
    const paint = (points: HeatPoint[]) =>
      drawHeat(cv, points, { w: cv.clientWidth, h: cv.clientHeight, radius: Math.max(70, cv.clientWidth / 11), ramp: RAMP, max: 9 });
    /** Where the eye has to turn to see the target, -1 to 1. */
    const aim = () => {
      if (!target) return { x: 0, y: 0 };
      const r = ev.getBoundingClientRect();
      const x = (target.x - r.left - r.width / 2) / (innerWidth * 0.5);
      const y = (target.y - r.top - r.height / 2) / (innerHeight * 0.5);
      const far = Math.max(1, Math.hypot(x, y));
      return { x: x / far, y: y / far };
    };
    size();
    addEventListener("resize", size);

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      words.forEach(read);
      paint(trail);
      const still = () => { const a = aim(); drawEye(ev, iris, a.x, a.y, 1); };
      still();
      addEventListener("resize", still);
      return () => {
        removeEventListener("resize", size);
        removeEventListener("resize", still);
      };
    }

    let at = 0;
    let nextLook = performance.now() + 500;
    let pointerAt = -Infinity;
    let blink = performance.now() + 3200;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (t - pointerAt > IDLE_MS && t > nextLook) {
        read(words[at]);
        at = (at + 1) % words.length;
        // A pause at the end of the line, as if thinking about it.
        nextLook = t + (at ? 330 : 2400);
      }
      trail = trail.filter((p) => t - p.t < FADE_MS);
      paint(trail.map((p) => ({ ...p, weight: p.weight * (1 - (t - p.t) / FADE_MS) })));
      const a = aim();
      // Quick, like a real jump, not a glide.
      now.x += (a.x - now.x) * 0.3;
      now.y += (a.y - now.y) * 0.3;
      const since = t - blink;
      if (since > 220) blink = t + 2600 + ((at * 977) % 2400);
      drawEye(ev, iris, now.x, now.y, since > 0 && since <= 220 ? Math.abs(since - 110) / 110 : 1);
    };
    // Nothing to draw once it's scrolled away.
    const watcher = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame);
      if (e.isIntersecting) frame = requestAnimationFrame(loop);
    });
    watcher.observe(hero);

    let last = 0;
    const move = (e: PointerEvent) => {
      const t = performance.now();
      pointerAt = t;
      if (t - last < 40) return;
      last = t;
      lookAt(e.clientX, e.clientY, 0.8);
    };
    hero.addEventListener("pointermove", move);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
      removeEventListener("resize", size);
      hero.removeEventListener("pointermove", move);
    };
  }, []);

  return (
    <section className="black hero" ref={section}>
      <canvas className="hero-heat" ref={heat} aria-hidden="true" />
      <div className="wrap">
        <h1>{text.split(" ").map((word, i) => <span key={i}>{i ? " " : ""}{word}</span>)}</h1>
        <div className="hero-foot">
          <div>{children}</div>
          <canvas className="hero-eye" ref={eye} aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
