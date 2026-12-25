import type { Eyes } from "./features.ts";
import type { Point } from "./types.ts";

export interface Sample {
  eyes: Eyes;
  target: Point;
  /** Which calibration dot this came from. Frames of one dot are near copies of each other. */
  group: number;
}

export interface GazeModel {
  predict(eyes: Eyes): Point;
  /** What suited this reader, for each direction. */
  choice: { x: Choice; y: Choice };
}

export interface Choice {
  view: View;
  lambda: number;
}

const LAMBDAS = [0.001, 0.01, 0.1, 1, 10];

/** Solves A·x = b for a symmetric positive definite A, by Cholesky decomposition. */
export function solve(A: number[][], b: number[]): number[] {
  const n = A.length;
  const L = A.map(() => new Float64Array(n));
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
  const x = [...b];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) x[i] -= L[i][k] * x[k];
    x[i] /= L[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) x[i] -= L[k][i] * x[k];
    x[i] /= L[i][i];
  }
  return x;
}

/** One number the regression sees: `floor` is the least it's assumed to vary, `weight` its say. */
interface Scale {
  floor?: number;
  weight?: number;
}

/**
 * Ridge regression on standardised columns, with an unpenalised intercept. The slow part is done
 * once, so trying several penalties is cheap.
 */
export function ridge(rows: number[][], targets: number[], scales: (column: number) => Scale = () => ({})) {
  const n = rows.length;
  if (!n) throw new Error("No calibration samples");
  const d = rows[0].length;
  const mean = Array.from({ length: d }, (_, i) => rows.reduce((t, r) => t + r[i], 0) / n);
  const centre = targets.reduce((t, v) => t + v, 0) / n;
  const factor = mean.map((m, i) => {
    const { floor = 1e-7, weight = 1 } = scales(i);
    const deviation = Math.sqrt(rows.reduce((t, r) => t + (r[i] - m) ** 2, 0) / n);
    // A column that never moved tells us nothing, so it gets no say.
    return deviation < 1e-7 ? 0 : weight / Math.max(deviation, floor);
  });
  const standard = (row: number[]) => row.map((v, i) => (v - mean[i]) * factor[i]);
  const Z = rows.map(standard);
  const A = mean.map(() => new Array<number>(d).fill(0));
  const b = new Array<number>(d).fill(0);
  Z.forEach((z, s) => {
    for (let i = 0; i < d; i++) {
      const v = z[i] / n;
      b[i] += v * (targets[s] - centre);
      for (let j = 0; j <= i; j++) A[i][j] += v * z[j];
    }
  });
  return (lambda: number) => {
    const w = solve(A.map((row, i) => row.map((v, j) => (i === j ? v + lambda : v))), b);
    return (row: number[]) => standard(row).reduce((t, v, i) => t + v * w[i], centre);
  };
}

/**
 * Ways of looking at the same eyes. Iris position alone is steadiest for most people. The curved
 * one bends for eyes near the edge of their range. The picture one still works when a reflection
 * on glasses pulls the iris points off.
 */
const VIEWS = {
  shape: (e: Eyes) => e.shape,
  curved: (e: Eyes) => {
    const s = e.shape;
    const x = (s[0] - s[3]) / 2;
    const y = (s[1] + s[4]) / 2;
    return [...s, x, y, x * x, y * y, x * y];
  },
  picture: (e: Eyes) => [...e.shape, ...e.picture],
};
export type View = keyof typeof VIEWS;

// People hold their head still for the dots, so its tiny movements would be scaled up into big
// signals. Then one real movement throws the result across the screen. These floors stop that.
const HEAD = [0.05, 0.05, 0.05, 0.1, 0.1, 0.2];
const scales = (i: number): Scale => (i < 6 ? {} : i < 12 ? { floor: HEAD[i - 6] } : { weight: 0.4 });

const middle = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};

/** Throws out each dot's odd frames: blinks, late glances and moments of glare. */
export function clean(samples: Sample[]): Sample[] {
  return [...new Set(samples.map((s) => s.group))].flatMap((g) => {
    const dot = samples.filter((s) => s.group === g);
    const typical = Array.from({ length: 6 }, (_, i) => middle(dot.map((s) => s.eyes.shape[i])));
    const spread = typical.map((m, i) => 1.4826 * middle(dot.map((s) => Math.abs(s.eyes.shape[i] - m))) + 0.004);
    const kept = dot.filter((s) => typical.every((m, i) => Math.abs(s.eyes.shape[i] - m) < 3.5 * spread[i]));
    return kept.length >= dot.length / 2 ? kept : dot;
  });
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function fit(samples: Sample[], choice: GazeModel["choice"]): GazeModel {
  const axis = (k: "x" | "y") => {
    const see = VIEWS[choice[k].view];
    const predict = ridge(samples.map((s) => see(s.eyes)), samples.map((s) => s.target[k]), scales)(choice[k].lambda);
    return (eyes: Eyes) => predict(see(eyes));
  };
  const x = axis("x");
  const y = axis("y");
  return { choice, predict: (eyes) => ({ x: x(eyes), y: y(eyes) }) };
}

/**
 * Finds what works for this reader by leaving out one whole dot at a time. Leaving out single
 * frames would always favour overfitting, because the same dot's other frames give the answer away.
 */
export function train(all: Sample[]): GazeModel {
  const samples = clean(all);
  const groups = [...new Set(samples.map((s) => s.group))];
  const best = { x: { view: "shape" as View, lambda: 0.1, error: Infinity }, y: { view: "shape" as View, lambda: 0.1, error: Infinity } };
  const views = (Object.keys(VIEWS) as View[]).filter((v) => v !== "picture" || samples[0].eyes.picture.length);
  if (groups.length > 2) {
    for (const view of views) {
      const rows = samples.map((s) => VIEWS[view](s.eyes));
      for (const k of ["x", "y"] as const) {
        const errors = LAMBDAS.map(() => 0);
        for (const g of groups) {
          const rest = samples.flatMap((s, i) => (s.group === g ? [] : [i]));
          const held = rows.filter((_, i) => samples[i].group === g);
          const target = samples.find((s) => s.group === g)!.target[k];
          const solveFor = ridge(rest.map((i) => rows[i]), rest.map((i) => samples[i].target[k]), scales);
          LAMBDAS.forEach((lambda, l) => (errors[l] += Math.abs(middle(held.map(solveFor(lambda))) - target)));
        }
        // The richer views have to earn it, or they'd win by luck.
        LAMBDAS.forEach((lambda, l) => {
          const error = errors[l] * (view === "shape" ? 1 : 1.05);
          if (error < best[k].error) best[k] = { view, lambda, error };
        });
      }
    }
  }
  return fit(samples, { x: { view: best.x.view, lambda: best.x.lambda }, y: { view: best.y.view, lambda: best.y.lambda } });
}
