/** Paints the iris once, so each frame only has to move it. */
export function paintIris(size: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const ctx = c.getContext("2d")!;
  const r = size / 2;
  ctx.translate(r, r);
  const base = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r);
  base.addColorStop(0, "#0d3a2a");
  base.addColorStop(0.55, "#2a8a66");
  base.addColorStop(0.86, "#1b664c");
  base.addColorStop(1, "#06140e");
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 7);
  ctx.fill();
  // The same eye every time: fibres are placed by a fixed formula, not by chance.
  for (let i = 0; i < 340; i++) {
    const wobble = Math.sin(i * 12.9898) * 43758.5453;
    const n = wobble - Math.floor(wobble);
    const a = (i / 340) * Math.PI * 2;
    const bend = (n - 0.5) * 0.16;
    const from = r * (0.36 + n * 0.12);
    const to = r * (0.66 + n * 0.28);
    ctx.strokeStyle = n > 0.66 ? "rgba(200,240,218,.55)" : n > 0.33 ? "rgba(120,200,160,.4)" : "rgba(5,30,20,.5)";
    ctx.lineWidth = r * (0.006 + n * 0.012);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from);
    ctx.quadraticCurveTo(Math.cos(a + bend) * (from + to) * 0.5, Math.sin(a + bend) * (from + to) * 0.5, Math.cos(a) * to, Math.sin(a) * to);
    ctx.stroke();
  }
  ctx.fillStyle = "#030303";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.4, 0, 7);
  ctx.fill();
  return c;
}

/** Draws the eye. `x` and `y` are where it looks, -1 to 1, and `lid` is 0 shut to 1 open. */
export function drawEye(canvas: HTMLCanvasElement, iris: HTMLCanvasElement, x: number, y: number, lid: number) {
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  const cx = w / 2;
  const cy = h * 0.58;
  const half = w * 0.48;
  // A curve only reaches three quarters of the way to its handles.
  const top = cy - h * 0.62 * lid + (1 - lid) * h * 0.3;
  const bottom = cy + h * 0.5;
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(cx - half, cy + h * 0.04);
    ctx.bezierCurveTo(cx - half * 0.5, top, cx + half * 0.45, top, cx + half, cy - h * 0.04);
    ctx.bezierCurveTo(cx + half * 0.5, bottom, cx - half * 0.45, bottom, cx - half, cy + h * 0.04);
  };
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  outline();
  ctx.clip();
  const white = ctx.createRadialGradient(cx, cy, h * 0.1, cx, cy, half);
  white.addColorStop(0, "#f4f8f5");
  white.addColorStop(0.6, "#d3ddd7");
  white.addColorStop(1, "#5d6b64");
  ctx.fillStyle = white;
  ctx.fillRect(0, 0, w, h);

  const r = h * 0.4;
  const ix = cx + x * half * 0.42;
  const iy = cy + y * h * 0.17;
  ctx.save();
  ctx.translate(ix, iy);
  // An iris turned away is seen at a slant, so it narrows in the direction it's looking.
  const turn = Math.atan2(y, x);
  ctx.rotate(turn);
  ctx.scale(1 - Math.min(0.14, Math.hypot(x, y) * 0.12), 1);
  ctx.rotate(-turn);
  ctx.drawImage(iris, -r, -r, r * 2, r * 2);
  ctx.restore();
  // The page it's reading, reflected.
  ctx.fillStyle = "rgba(255,255,255,.82)";
  [0.34, 0.3, 0.2].forEach((width, i) => ctx.fillRect(cx - r * 0.42 + x * r * 0.5, iy - r * 0.44 + i * r * 0.115, r * width, r * 0.065));

  const shade = ctx.createLinearGradient(0, cy - h * 0.55, 0, cy + h * 0.1);
  shade.addColorStop(0, "rgba(0,0,0,.75)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // The fold above the lid.
  ctx.strokeStyle = "#2f6f58";
  ctx.lineWidth = h * 0.008;
  ctx.beginPath();
  ctx.moveTo(cx - half * 0.86, cy - h * 0.17);
  ctx.bezierCurveTo(cx - half * 0.45, cy - h * 0.7, cx + half * 0.42, cy - h * 0.7, cx + half * 0.88, cy - h * 0.2);
  ctx.stroke();
}
