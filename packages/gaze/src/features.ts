import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

// Landmark numbers from MediaPipe's face mesh. The last ten points are the irises.
const EYES = [
  { outer: 33, inner: 133, top: 159, bottom: 145, iris: 468 },
  { outer: 263, inner: 362, top: 386, bottom: 374, iris: 473 },
];

/** Lids closer than this, as a fraction of the eye's width, count as a blink. */
const SHUT = 0.12;

/**
 * Turns a face into the numbers the calibration learns from: where each iris sits between the
 * corners of its eye, how open the eye is, and where the head is and which way it points.
 * Returns null during a blink.
 */
export function eyeFeatures(
  face: NormalizedLandmark[],
  matrix: ArrayLike<number>,
  aspect: number,
): number[] | null {
  if (face.length < 478 || matrix.length < 16) return null;
  // Landmarks are 0 to 1 on both axes. Undo that so distances mean the same in x and y.
  const at = (i: number) => ({ x: face[i].x * aspect, y: face[i].y });
  const out: number[] = [];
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
    const open = Math.hypot(top.x - bottom.x, top.y - bottom.y) / width;
    if (open < SHUT) return null;
    // Along the eye and across it, so tilting your head doesn't look like looking up. The outer
    // to inner axis points opposite ways in the two eyes, so flip one to keep "down" positive.
    const side = ux >= 0 ? 1 : -1;
    out.push((dx * ux + dy * uy) / width, (side * (dy * ux - dx * uy)) / width, open);
  }
  // Column-major 4x4. The third column is the way the face points, the fourth is its position.
  out.push(matrix[8], matrix[9], matrix[4], matrix[12] / 10, matrix[13] / 10, matrix[14] / 10);
  return out;
}
