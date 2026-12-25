import type { Fixation, Point } from "./types.ts";

/**
 * One Euro filter (Casiez et al., 2012). Smooths hard while the eyes are still, and lets go
 * when they jump, so a steady look doesn't jitter and a glance doesn't lag.
 */
export class OneEuro {
  private last: { x: number; dx: number; t: number } | null = null;

  constructor(
    private minCutoff = 1,
    private beta = 0.002,
  ) {}

  next(x: number, t: number): number {
    if (!this.last) {
      this.last = { x, dx: 0, t };
      return x;
    }
    const dt = Math.max((t - this.last.t) / 1000, 1e-3);
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    const dx = this.last.dx + alpha(1) * ((x - this.last.x) / dt - this.last.dx);
    const value = this.last.x + alpha(this.minCutoff + this.beta * Math.abs(dx)) * (x - this.last.x);
    this.last = { x: value, dx, t };
    return value;
  }

  reset() {
    this.last = null;
  }
}

/** Groups points into fixations: stay within `radius` of the running centre and it's one look. */
export class Fixations {
  private n = 0;
  private x = 0;
  private y = 0;
  private start = 0;
  private end = 0;

  constructor(
    private radius: number,
    private emit: (fixation: Fixation) => void,
    private minMs = 100,
    private maxMs = 1000,
  ) {}

  push(p: Point, t: number) {
    // Lost face, blink or sleeping tab: that time wasn't spent reading.
    if (this.n && t - this.end > 250) this.flush();
    if (this.n && Math.hypot(p.x - this.x, p.y - this.y) > this.radius) this.flush();
    if (!this.n) this.start = t;
    this.n++;
    this.x += (p.x - this.x) / this.n;
    this.y += (p.y - this.y) / this.n;
    this.end = t;
    // Long stares go out in pieces so a live dashboard doesn't wait for them to end.
    if (t - this.start >= this.maxMs) {
      this.flush();
      this.start = this.end = t;
      this.n = 1;
      this.x = p.x;
      this.y = p.y;
    }
  }

  flush() {
    const ms = this.end - this.start;
    if (this.n && ms >= this.minMs) this.emit({ x: this.x, y: this.y, ms });
    this.n = this.x = this.y = 0;
  }
}
