import type { Point } from "./types.ts";

export interface Sample {
  features: number[];
  target: Point;
  /** Which calibration dot this came from. Frames of one dot are near copies of each other. */
  group: number;
}

export interface GazeModel {
  predict(features: number[]): Point;
  lambda: number;
}

const LAMBDAS = [0.001, 0.01, 0.1, 1, 10, 100];

/** Solves A·X = B for a symmetric positive definite A, by Cholesky decomposition. */
export function solve(A: number[][], B: number[][]): number[][] {
  const n = A.length;
  const L = A.map(() => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = A[i][j];
      for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
      if (i === j) {
        if (sum <= 0) throw new Error("Matrix is not positive definite");
        L[i][i] = Math.sqrt(sum);
      } else L[i][j] = sum / L[j][j];
    }
  }
  const columns = B[0].length;
  const X = B.map((row) => [...row]);
  for (let c = 0; c < columns; c++) {
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < i; k++) X[i][c] -= L[i][k] * X[k][c];
      X[i][c] /= L[i][i];
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let k = i + 1; k < n; k++) X[i][c] -= L[k][i] * X[k][c];
      X[i][c] /= L[i][i];
    }
  }
  return X;
}

/** Ridge regression on standardised features, with an unpenalised intercept. */
export function fit(samples: Sample[], lambda: number): GazeModel {
  const n = samples.length;
  if (!n) throw new Error("No calibration samples");
  const d = samples[0].features.length;
  const mean = new Array<number>(d).fill(0);
  const centre = { x: 0, y: 0 };
  for (const s of samples) {
    s.features.forEach((f, i) => (mean[i] += f / n));
    centre.x += s.target.x / n;
    centre.y += s.target.y / n;
  }
  const scale = mean.map((m, i) => Math.sqrt(samples.reduce((t, s) => t + (s.features[i] - m) ** 2, 0) / n));
  // A feature that never moved during calibration tells us nothing, so it gets no say.
  const standardise = (f: number[]) => f.map((v, i) => (scale[i] > 1e-7 ? (v - mean[i]) / scale[i] : 0));

  const A = mean.map((_, i) => mean.map((_, j) => (i === j ? lambda : 0)));
  const B = mean.map(() => [0, 0]);
  for (const s of samples) {
    const z = standardise(s.features);
    for (let i = 0; i < d; i++) {
      for (let j = 0; j < d; j++) A[i][j] += (z[i] * z[j]) / n;
      B[i][0] += (z[i] * (s.target.x - centre.x)) / n;
      B[i][1] += (z[i] * (s.target.y - centre.y)) / n;
    }
  }
  const W = solve(A, B);
  return {
    lambda,
    predict(features) {
      const z = standardise(features);
      return {
        x: centre.x + z.reduce((t, v, i) => t + v * W[i][0], 0),
        y: centre.y + z.reduce((t, v, i) => t + v * W[i][1], 0),
      };
    },
  };
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Picks the penalty by leaving out one whole dot at a time. Leaving out single frames would
 * always favour overfitting, because the same dot's other frames give the answer away.
 */
export function train(samples: Sample[]): GazeModel {
  const groups = [...new Set(samples.map((s) => s.group))];
  let best = { lambda: 0.1, error: Infinity };
  if (groups.length > 2) {
    for (const lambda of LAMBDAS) {
      let error = 0;
      for (const g of groups) {
        const model = fit(samples.filter((s) => s.group !== g), lambda);
        const held = samples.filter((s) => s.group === g);
        error += held.reduce((t, s) => t + distance(model.predict(s.features), s.target), 0) / held.length;
      }
      if (error < best.error) best = { lambda, error };
    }
  }
  return fit(samples, best.lambda);
}
