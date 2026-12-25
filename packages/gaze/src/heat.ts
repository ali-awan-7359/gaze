export interface HeatPoint {
  x: number;
  y: number;
  weight: number;
}

export type Ramp = [r: number, g: number, b: number, a: number][];

/** One hue, so more always looks like more. For white pages. */
export const ON_WHITE: Ramp = [[165, 218, 187, 0], [165, 218, 187, 0.55], [84, 168, 128, 0.7], [27, 102, 76, 0.8]];
/** The same hue the other way up, for black pages. */
export const ON_BLACK: Ramp = [[27, 102, 76, 0], [27, 102, 76, 0.75], [165, 218, 187, 0.85], [255, 255, 255, 0.95]];

/** Draws a heatmap into `canvas`, whose CSS box should cover `w` by `h` pixels. */
export function drawHeat(canvas: HTMLCanvasElement, points: HeatPoint[], o: { w: number; h: number; radius: number; ramp?: Ramp; max?: number }) {
  // It's all blur, so a small canvas stretched up looks the same and costs far less.
  const scale = Math.min(1, 12 / o.radius, 1600 / Math.max(o.w, o.h));
  const w = (canvas.width = Math.max(1, Math.round(o.w * scale)));
  const h = (canvas.height = Math.max(1, Math.round(o.h * scale)));
  const ctx = canvas.getContext("2d");
  if (!ctx || !points.length) return;

  const heat = new Float32Array(w * h);
  const sigma = (o.radius * scale) / 2;
  const reach = Math.ceil(sigma * 3);
  // Slide the curve down so it reaches zero at the rim, or each spot would show a faint edge.
  const rim = Math.exp(-4.5);
  for (const p of points) {
    const px = p.x * scale;
    const py = p.y * scale;
    for (let y = Math.max(0, Math.floor(py - reach)); y < Math.min(h, py + reach); y++) {
      for (let x = Math.max(0, Math.floor(px - reach)); x < Math.min(w, px + reach); x++) {
        const v = Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (2 * sigma * sigma)) - rim;
        if (v > 0) heat[y * w + x] += p.weight * v;
      }
    }
  }
  let max = o.max ?? 0;
  if (!o.max) for (const v of heat) if (v > max) max = v;
  if (!max) return;

  const ramp = o.ramp ?? ON_WHITE;
  const image = ctx.createImageData(w, h);
  for (let i = 0; i < heat.length; i++) {
    if (!heat[i]) continue;
    // Lifts the low end, so one long stare doesn't hide everything else.
    const at = Math.min(1, heat[i] / max) ** 0.7 * (ramp.length - 1);
    const lo = Math.min(ramp.length - 2, Math.floor(at));
    const f = at - lo;
    for (let c = 0; c < 4; c++) {
      const v = ramp[lo][c] + (ramp[lo + 1][c] - ramp[lo][c]) * f;
      image.data[i * 4 + c] = c === 3 ? v * 255 : v;
    }
  }
  ctx.putImageData(image, 0, 0);
}
