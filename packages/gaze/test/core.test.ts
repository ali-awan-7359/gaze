import { describe, expect, it } from "vitest";
import { credit, erf, overlap, sigmaFromError } from "../src/areas.ts";
import { level, readEyes, type Eyes } from "../src/features.ts";
import { clean, distance, ridge, solve, train, type Sample } from "../src/ridge.ts";
import { Fixations, OneEuro } from "../src/smooth.ts";
import type { Area, Fixation } from "../src/types.ts";

/** Small seeded generator, so a failure is the same failure every time. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const gaussian = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

describe("ridge regression", () => {
  it("solves a linear system", () => {
    const x = solve([[4, 2], [2, 3]], [10, 9]);
    expect(x[0]).toBeCloseTo(1.5);
    expect(x[1]).toBeCloseTo(2);
  });

  it("recovers a line and ignores a column that never moved", () => {
    const rows = Array.from({ length: 25 }, (_, i) => [(i % 5) / 5, Math.floor(i / 5) / 5, 7]);
    const predict = ridge(rows, rows.map(([a, b]) => 100 + 900 * a + 50 * b))(1e-9);
    expect(predict([0.5, 0.2, 999])).toBeCloseTo(560, 2);
  });
});

describe("calibration", () => {
  const dots = [0.08, 0.36, 0.64, 0.92].flatMap((v) => [0.08, 0.36, 0.64, 0.92].map((u) => ({ x: u * 1400, y: v * 800 })));
  const checks = [{ x: 420, y: 240 }, { x: 980, y: 240 }, { x: 420, y: 560 }, { x: 980, y: 560 }];
  const guessing = checks.reduce((t, c) => t + distance(c, { x: 700, y: 400 }), 0) / 4;

  /** Eyes looking at a point. `noise` is jitter on the iris; the picture has its own, fixed, jitter. */
  function reader(noise: number, seed = 7) {
    const r = random(seed);
    const mix = Array.from({ length: 30 }, () => [gaussian(r), gaussian(r)]);
    return (p: { x: number; y: number }): Eyes => {
      const x = (p.x - 700) / 9000;
      const y = (p.y - 400) / 14000;
      const j = () => gaussian(r) * noise;
      return {
        shape: [x + j(), y + j(), 0.3 + j(), -x + j(), y + j(), 0.3 + j(), ...Array.from({ length: 6 }, () => gaussian(r) * 0.003)],
        picture: mix.map(([a, b]) => a * x * 12 + b * y * 12 + gaussian(r) * 0.08),
        open: 0.3,
      };
    };
  }
  const look = (see: (p: { x: number; y: number }) => Eyes): Sample[] =>
    dots.flatMap((target, group) => Array.from({ length: 22 }, () => ({ eyes: see(target), target, group })));
  const error = (predict: (e: Eyes) => { x: number; y: number }, see: (p: { x: number; y: number }) => Eyes) =>
    checks.reduce((t, c) => {
      const ps = Array.from({ length: 25 }, () => predict(see(c)));
      return t + distance({ x: ps.reduce((a, p) => a + p.x, 0) / 25, y: ps.reduce((a, p) => a + p.y, 0) / 25 }, c) / 4;
    }, 0);

  it("finds unseen dots through noise, far better than guessing the middle", () => {
    const see = reader(0.004);
    expect(error(train(look(see)).predict, see)).toBeLessThan(guessing / 4);
  });

  it("turns to the picture when reflections ruin the iris points", () => {
    const see = reader(0.08);
    const model = train(look(see));
    expect([model.choice.x.view, model.choice.y.view]).toContain("picture");
    expect(error(model.predict, see)).toBeLessThan(guessing / 3);
  });

  it("isn't thrown across the screen by a small head movement", () => {
    const see = reader(0.004);
    const model = train(look(see));
    const eyes = see({ x: 700, y: 400 });
    const moved = { ...eyes, shape: eyes.shape.map((v, i) => (i >= 6 ? v + 0.05 : v)) };
    expect(distance(model.predict(eyes), model.predict(moved))).toBeLessThan(90);
  });

  it("throws out blinks and glances away", () => {
    const see = reader(0.002);
    const target = dots[0];
    const good = Array.from({ length: 20 }, () => ({ eyes: see(target), target, group: 0 }));
    const bad = Array.from({ length: 3 }, () => ({ eyes: see({ x: 1300, y: 700 }), target, group: 0 }));
    expect(clean([...good, ...bad]).filter((s) => bad.includes(s))).toEqual([]);
  });
});

describe("eye features", () => {
  const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -50, 1];
  /** A face whose irises are moved by (ix, iy), then rolled by `tilt` radians. */
  function face(ix: number, iy: number, tilt = 0, open = 0.015) {
    const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    const set = (i: number, x: number, y: number) => {
      const dx = x - 0.5;
      const dy = y - 0.5;
      points[i] = { x: 0.5 + dx * Math.cos(tilt) - dy * Math.sin(tilt), y: 0.5 + dx * Math.sin(tilt) + dy * Math.cos(tilt), z: 0, visibility: 1 };
    };
    set(33, 0.35, 0.5); set(133, 0.45, 0.5); set(159, 0.4, 0.5 - open); set(145, 0.4, 0.5 + open); set(468, 0.4 + ix, 0.5 + iy);
    set(362, 0.55, 0.5); set(263, 0.65, 0.5); set(386, 0.6, 0.5 - open); set(374, 0.6, 0.5 + open); set(473, 0.6 + ix, 0.5 + iy);
    return points;
  }

  it("says the same thing when the head tilts", () => {
    const straight = readEyes(face(0.01, 0.005), matrix, 1)!.shape;
    const tilted = readEyes(face(0.01, 0.005, 0.3), matrix, 1)!.shape;
    straight.forEach((v, i) => expect(tilted[i]).toBeCloseTo(v, 6));
  });

  it("gives both eyes the same sign for down", () => {
    const f = readEyes(face(0, 0.01), matrix, 1)!.shape;
    expect(f[1]).toBeGreaterThan(0);
    expect(f[4]).toBeCloseTo(f[1], 6);
  });

  it("reads the same picture in dim light, and shrugs off a patch of glare", () => {
    const eye = Array.from({ length: 50 }, (_, i) => 60 + ((i * 37) % 90));
    const plain = level(eye);
    level(eye.map((v) => v * 0.5 + 10)).forEach((v, i) => expect(v).toBeCloseTo(plain[i], 6));
    const glared = level(eye.map((v, i) => (i < 4 ? 255 : v)));
    const off = glared.slice(4).reduce((t, v, i) => t + Math.abs(v - plain[i + 4]), 0) / 46;
    expect(off).toBeLessThan(0.2);
  });

  it("drops blinks and missing faces", () => {
    expect(readEyes(face(0, 0, 0, 0.002), matrix, 1)).toBeNull();
    expect(readEyes([], matrix, 1)).toBeNull();
  });
});

describe("smoothing", () => {
  it("calms jitter but still arrives after a jump", () => {
    const r = random(3);
    const filter = new OneEuro();
    const out: number[] = [];
    for (let i = 0; i < 60; i++) out.push(filter.next(500 + gaussian(r) * 30, i * 33));
    const spread = Math.max(...out.slice(20)) - Math.min(...out.slice(20));
    expect(spread).toBeLessThan(80);
    let last = 0;
    for (let i = 60; i < 90; i++) last = filter.next(1200, i * 33);
    expect(Math.abs(last - 1200)).toBeLessThan(40);
  });

  it("splits looks by place, and doesn't count time when the face was gone", () => {
    const seen: Fixation[] = [];
    const f = new Fixations(50, (x) => seen.push(x));
    for (let t = 0; t <= 300; t += 30) f.push({ x: 100, y: 100 }, t);
    for (let t = 330; t <= 630; t += 30) f.push({ x: 600, y: 100 }, t);
    for (let t = 5000; t <= 5300; t += 30) f.push({ x: 600, y: 100 }, t);
    f.flush();
    expect(seen.map((s) => [s.x, s.ms])).toEqual([[100, 300], [600, 300], [600, 300]]);
  });

  it("sends a long stare in pieces without losing time", () => {
    const seen: Fixation[] = [];
    const f = new Fixations(50, (x) => seen.push(x));
    for (let t = 0; t <= 3000; t += 50) f.push({ x: 1, y: 1 }, t);
    f.flush();
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.reduce((t, s) => t + s.ms, 0)).toBe(3000);
  });
});

describe("crediting areas", () => {
  const area = (id: string, y: number, h: number): Area => ({ id, label: id, kind: "text", x: 0, y, w: 800, h });

  it("knows the error function", () => {
    expect(erf(0)).toBeCloseTo(0, 6);
    expect(erf(1)).toBeCloseTo(0.8427008, 6);
    expect(erf(-1)).toBeCloseTo(-0.8427008, 6);
  });

  it("gives nearly everything to a big area looked at squarely", () => {
    expect(overlap({ x: 400, y: 300 }, area("a", 0, 600), 50)).toBeGreaterThan(0.99);
  });

  it("splits a look on the border evenly, and never hands out more time than there was", () => {
    const looks = credit({ x: 400, y: 200, ms: 1000 }, [area("a", 0, 200), area("b", 200, 200)], 60);
    expect(looks.map((l) => l.area)).toEqual(["a", "b"]);
    expect(Math.abs(looks[0].ms - looks[1].ms)).toBeLessThanOrEqual(1);
    expect(looks[0].ms + looks[1].ms).toBeLessThanOrEqual(1000);
  });

  it("credits nothing for looking away", () => {
    expect(credit({ x: 4000, y: 200, ms: 1000 }, [area("a", 0, 200)], 60)).toEqual([]);
  });

  it("turns measured error into a spread", () => {
    expect(sigmaFromError(125.33)).toBeCloseTo(100, 1);
    expect(sigmaFromError(0)).toBe(12);
  });
});
