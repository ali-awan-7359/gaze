import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

// Landmark numbers from MediaPipe's face mesh. The last ten points are the irises.
const EYES = [
  { outer: 33, inner: 133, top: 159, bottom: 145, iris: 468 },
  { outer: 263, inner: 362, top: 386, bottom: 374, iris: 473 },
];

/** Nobody's eyes are this narrow while open. Each reader's own limit is learned in calibration. */
const SHUT = 0.05;

export interface Eyes {
  /** Where each iris sits in its eye, how open the eyes are, and the head's direction and place. */
  shape: number[];
  /** Both eyes as tiny grey pictures. Empty when no picture was available. */
  picture: number[];
  /** Lid gap over eye width, averaged over both eyes. */
  open: number;
}

/**
 * Turns a face into the numbers the calibration learns from. Returns null when the eyes are shut
 * or the face isn't all there.
 */
export function readEyes(face: NormalizedLandmark[], matrix: ArrayLike<number>, aspect: number, picture: number[] = []): Eyes | null {
  if (face.length < 478 || matrix.length < 16) return null;
  // Landmarks are 0 to 1 on both axes. Undo that so distances mean the same in x and y.
  const at = (i: number) => ({ x: face[i].x * aspect, y: face[i].y });
  const shape: number[] = [];
  let open = 0;
  for (const eye of EYES) {
    const a = at(eye.outer);
    const b = at(eye.inner);
    const iris = at(eye.iris);
    const width = Math.hypot(b.x - a.x, b.y - a.y);
    if (width < 1e-6) return null;
    const ux = (b.x - a.x) / width;
    const uy = (b.y - a.y) / width;
    const dx = iris.x - (a.x + b.x) / 2;
    const dy = iris.y - (a.y + b.y) / 2;
    const top = at(eye.top);
    const bottom = at(eye.bottom);
    const gap = Math.hypot(top.x - bottom.x, top.y - bottom.y) / width;
    if (gap < SHUT) return null;
    open += gap / 2;
    // Along the eye and across it, so tilting your head doesn't look like looking up. The outer
    // to inner axis points opposite ways in the two eyes, so flip one to keep "down" positive.
    const side = ux >= 0 ? 1 : -1;
    shape.push((dx * ux + dy * uy) / width, (side * (dy * ux - dx * uy)) / width, gap);
  }
  // Column-major 4x4. The third column is the way the face points, the fourth is its position.
  shape.push(matrix[8], matrix[9], matrix[4], matrix[12] / 10, matrix[13] / 10, matrix[14] / 10);
  return { shape, picture, open };
}

const COLS = 10;
const ROWS = 5;
/** Drawn this many times bigger and averaged down, or thin details would flicker. */
const OVER = 4;

/** Cuts both eyes out of a video frame, levelled and scaled to the same small size. */
export class EyePictures {
  private canvas = Object.assign(document.createElement("canvas"), { width: COLS * OVER, height: ROWS * OVER * 2 });
  private ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;

  /** `glare` is the share of the eyes that's blown out to white, as when glasses reflect a screen. */
  read(video: HTMLVideoElement, face: NormalizedLandmark[]): { picture: number[]; glare: number } {
    const { ctx } = this;
    const w = COLS * OVER;
    const h = ROWS * OVER;
    EYES.forEach((eye, i) => {
      // Always from the picture's left to its right, so neither eye comes out upside down.
      const [l, r] = i === 0 ? [face[eye.outer], face[eye.inner]] : [face[eye.inner], face[eye.outer]];
      const lx = l.x * video.videoWidth;
      const ly = l.y * video.videoHeight;
      const dx = r.x * video.videoWidth - lx;
      const dy = r.y * video.videoHeight - ly;
      const scale = w / (Math.hypot(dx, dy) * 1.15);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, i * h, w, h);
      ctx.clip();
      ctx.translate(w / 2, i * h + h / 2);
      ctx.rotate(-Math.atan2(dy, dx));
      ctx.scale(scale, scale);
      ctx.drawImage(video, -(lx + dx / 2), -(ly + dy / 2));
      ctx.restore();
    });
    const { data } = ctx.getImageData(0, 0, w, h * 2);
    let white = 0;
    const grey = new Array<number>(COLS * ROWS * 2).fill(0);
    for (let y = 0; y < h * 2; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const v = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        if (v > 240) white++;
        grey[Math.floor(y / OVER) * COLS + Math.floor(x / OVER)] += v / (OVER * OVER);
      }
    }
    return { picture: [...level(grey.slice(0, COLS * ROWS)), ...level(grey.slice(COLS * ROWS))], glare: white / (w * h * 2) };
  }
}

/** Evens out brightness and contrast. Built on the middle half of the pixels, so glare can't skew it. */
export function level(grey: number[]): number[] {
  const sorted = [...grey].sort((a, b) => a - b);
  const q = (f: number) => sorted[Math.floor((sorted.length - 1) * f)];
  const spread = Math.max(q(0.75) - q(0.25), 4);
  return grey.map((v) => Math.max(-1.5, Math.min(1.5, (v - q(0.5)) / spread)));
}
