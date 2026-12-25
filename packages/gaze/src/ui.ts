import type { Camera, Frame } from "./camera.ts";
import { clean, distance, fit, train, type GazeModel, type Sample } from "./ridge.ts";
import type { Accuracy, Point } from "./types.ts";

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.panel, .badge { font: 17px/1.5 "Host Grotesk", "Helvetica Neue", Arial, sans-serif; color: #fff; background: #050505; }
.full { position: fixed; inset: 0; z-index: 2147483646; display: grid; place-items: center; padding: 20px; overflow: auto; }
.box { width: min(480px, 100%); }
h2 { font-size: 34px; line-height: 1.1; letter-spacing: -.03em; font-weight: 500; margin: 0 0 16px; }
p { margin: 0 0 14px; color: #d6d6d6; }
.row { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 26px; }
button { font: inherit; font-weight: 600; min-height: 48px; padding: 8px 20px; border: 0; border-radius: 0; cursor: pointer; background: #fff; color: #050505; }
button:hover { background: #a5dabb; }
button.quiet { background: none; color: #fff; text-decoration: underline; text-underline-offset: 5px; font-weight: 400; }
button.quiet:hover { color: #a5dabb; }
button:disabled { opacity: .45; cursor: default; }
:focus-visible { outline: 3px solid #a5dabb; outline-offset: 3px; }
video { display: block; width: 100%; aspect-ratio: 16/10; object-fit: cover; transform: scaleX(-1); background: #1a1a1a; margin-bottom: 18px; }
.dot { position: fixed; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; border: 2px solid #a5dabb; display: grid; place-items: center; transition: left .35s ease, top .35s ease; }
.dot::after { content: ""; width: 10px; height: 10px; border-radius: 50%; background: #fff; }
.dot i { position: absolute; inset: 0; border-radius: 50%; background: #1b664c; transform: scale(var(--p, 0)); z-index: -1; }
.hint { position: fixed; left: 0; right: 0; top: 34%; text-align: center; padding: 0 20px; }
.badge { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; display: flex; align-items: center; gap: 12px; padding: 4px 4px 4px 14px; font-size: 15px; }
.badge::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: #a5dabb; }
.badge button { min-height: 44px; padding: 4px 14px; }
@media (prefers-reduced-motion: reduce) { .dot { transition: none; } }
`;

export const FIT_DOTS: Point[] = [
  [0.5, 0.5], [0.08, 0.08], [0.5, 0.08], [0.92, 0.08], [0.71, 0.5], [0.92, 0.5], [0.92, 0.92],
  [0.5, 0.92], [0.5, 0.72], [0.08, 0.92], [0.08, 0.5], [0.29, 0.5], [0.5, 0.28],
].map(([x, y]) => ({ x, y }));
/** Never trained on, so the error they give is an honest one. */
export const CHECK_DOTS: Point[] = [[0.3, 0.28], [0.7, 0.28], [0.7, 0.72], [0.3, 0.72]].map(([x, y]) => ({ x, y }));

/** Above this, reflections are covering the eyes. */
const GLARE = 0.04;

export interface Calibration {
  model: GazeModel;
  accuracy: Accuracy;
  glare: boolean;
  /** Eyes narrower than this are mid-blink, for this reader. */
  shut: number;
}

const SETTLE_MS = 700;
const FRAMES = 22;
/** A slow computer can move on with fewer frames once it has had this long. */
const ENOUGH_FRAMES = 8;
const LONG_ENOUGH_MS = 2500;
/** This long without seeing open eyes, and something is in the way. */
const GIVE_UP_MS = 6000;

export class Ui {
  private host = document.createElement("div");
  private root = this.host.attachShadow({ mode: "open" });
  private before: Element | null = null;

  constructor() {
    this.host.dataset.gazeIgnore = "";
    document.body.append(this.host);
  }

  clear() {
    this.root.innerHTML = `<style>${CSS}</style>`;
    if (this.before instanceof HTMLElement) this.before.focus({ preventScroll: true });
    this.before = null;
  }

  destroy() {
    this.clear();
    this.host.remove();
  }

  private screen(html: string, label: string) {
    this.before ??= document.activeElement;
    this.root.innerHTML = `<style>${CSS}</style><div class="panel full" role="dialog" aria-modal="true" aria-label="${label}">${html}</div>`;
    const panel = this.root.querySelector<HTMLElement>(".full")!;
    // Keep Tab inside the dialog.
    panel.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const all = [...panel.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      if (!all.length) return e.preventDefault();
      const at = all.indexOf(this.root.activeElement as HTMLButtonElement);
      e.preventDefault();
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
    });
    return panel;
  }

  /** Shows a message with buttons. Resolves to the button's index; Escape picks the last one. */
  ask(title: string, paragraphs: string[], buttons: string[]): Promise<number> {
    const panel = this.screen(`<div class="box"><h2></h2><div class="text"></div><div class="row"></div></div>`, title);
    panel.querySelector("h2")!.textContent = title;
    for (const text of paragraphs) panel.querySelector(".text")!.append(Object.assign(document.createElement("p"), { textContent: text }));
    return new Promise((resolve) => {
      buttons.forEach((text, i) => {
        const b = Object.assign(document.createElement("button"), { textContent: text, className: i ? "quiet" : "" });
        b.onclick = () => resolve(i);
        panel.querySelector(".row")!.append(b);
      });
      panel.addEventListener("keydown", (e) => e.key === "Escape" && resolve(buttons.length - 1));
      panel.querySelector("button")!.focus();
    });
  }

  message(title: string, text: string) {
    const panel = this.screen(`<div class="box" role="status"><h2></h2><p></p></div>`, title);
    panel.querySelector("h2")!.textContent = title;
    panel.querySelector("p")!.textContent = text;
  }

  /** Lets people line themselves up before the dots. Resolves false if they back out. */
  position(camera: Camera): Promise<boolean> {
    const panel = this.screen(
      `<div class="box"><div class="cam"></div><h2 role="status">Looking for your face</h2>
       <p>Sit so your eyes are level with the camera, with light on your face. Then follow the dots with your eyes and keep your head still. It takes about 25 seconds. Glasses are fine.</p>
       <div class="row"><button class="go" disabled>Start the dots</button><button class="quiet no">Cancel</button></div></div>`,
      "Line up your face",
    );
    // A second element for the preview. Browsers pause a video when it leaves the page, so showing
    // the one being tracked would freeze it as soon as the dots replaced this screen.
    const preview = Object.assign(document.createElement("video"), { muted: true, playsInline: true, srcObject: camera.video.srcObject });
    panel.querySelector(".cam")!.append(preview);
    void preview.play().catch(() => {});
    const title = panel.querySelector("h2")!;
    const go = panel.querySelector<HTMLButtonElement>(".go")!;
    panel.querySelector<HTMLButtonElement>(".no")!.focus();
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        camera.onFrame = () => {};
        resolve(ok);
      };
      let glare = 0;
      camera.onFrame = (f) => {
        glare += (f.glare - glare) * 0.1;
        const text = !f.face ? "Looking for your face" : f.size < 0.12 ? "Come a little closer" : f.size > 0.6 ? "Move back a little" : glare > GLARE ? "Your glasses are catching the light. Tilt your screen or turn off a lamp" : "That's a good spot";
        if (title.textContent !== text) title.textContent = text;
        go.disabled = !f.face || f.size < 0.12;
      };
      go.onclick = () => done(true);
      panel.querySelector<HTMLButtonElement>(".no")!.onclick = () => done(false);
      panel.addEventListener("keydown", (e) => e.key === "Escape" && done(false));
    });
  }

  /** Thirteen dots to learn from, then four it has never seen to measure how far off it is. */
  async calibrate(camera: Camera): Promise<Calibration | null> {
    const panel = this.screen(`<p class="hint" role="status">Look at each dot until it moves</p><div class="dot"><i></i></div>`, "Follow the dots");
    panel.tabIndex = -1;
    panel.focus();
    let cancelled = false;
    let glare = 0;
    let frames = 0;
    panel.addEventListener("keydown", (e) => e.key === "Escape" && (cancelled = true));
    const dot = panel.querySelector<HTMLElement>(".dot")!;
    const hint = panel.querySelector<HTMLElement>(".hint")!;

    const watch = async (at: Point, group: number): Promise<Sample[]> => {
      const target = { x: at.x * innerWidth, y: at.y * innerHeight };
      dot.style.left = `${target.x}px`;
      dot.style.top = `${target.y}px`;
      dot.style.setProperty("--p", "0");
      const start = performance.now();
      let seen = start;
      const samples: Sample[] = [];
      while (samples.length < FRAMES) {
        const frame = await nextFrame(camera);
        if (cancelled) return [];
        const now = performance.now();
        const waited = now - start;
        if (frame?.eyes) seen = now;
        if (now - seen > GIVE_UP_MS) throw new Error("face-lost");
        // The eyes need a moment to arrive, and frames from the trip would teach it wrong.
        if (waited < SETTLE_MS || !frame?.eyes) continue;
        samples.push({ eyes: frame.eyes, target, group });
        glare += frame.glare;
        frames++;
        dot.style.setProperty("--p", String(samples.length / FRAMES));
        if (samples.length >= ENOUGH_FRAMES && waited > LONG_ENOUGH_MS) break;
      }
      return samples;
    };

    const learned: Sample[] = [];
    for (const [i, at] of FIT_DOTS.entries()) {
      learned.push(...(await watch(at, i)));
      if (cancelled) return null;
      if (i === 1) hint.textContent = "";
    }
    const model = train(learned);
    hint.textContent = "Four more, to check how close it is";
    const middle = { x: innerWidth / 2, y: innerHeight / 2 };
    const checks: Sample[] = [];
    let errorPx = 0;
    let baselinePx = 0;
    for (const [i, at] of CHECK_DOTS.entries()) {
      const samples = clean(await watch(at, FIT_DOTS.length + i));
      if (cancelled) return null;
      checks.push(...samples);
      // Judge the middle of each dot's guesses, which is what a fixation uses.
      const guesses = samples.map((s) => model.predict(s.eyes));
      const guess = { x: median(guesses.map((g) => g.x)), y: median(guesses.map((g) => g.y)) };
      errorPx += distance(guess, samples[0].target) / CHECK_DOTS.length;
      baselinePx += distance(middle, samples[0].target) / CHECK_DOTS.length;
    }
    // The error is measured, so the four check dots can now help too.
    const all = [...clean(learned), ...checks];
    const narrowest = Math.min(...[...new Set(all.map((s) => s.group))].map((g) => median(all.filter((s) => s.group === g).map((s) => s.eyes.open))));
    return {
      model: fit(all, model.choice),
      accuracy: { errorPx: Math.round(errorPx), baselinePx: Math.round(baselinePx) },
      glare: glare / frames > GLARE,
      shut: narrowest * 0.7,
    };
  }

  /** Always on screen while tracking, so nobody forgets it's on. */
  badge(text: string, onStop: () => void) {
    this.clear();
    const badge = document.createElement("div");
    badge.className = "badge";
    const stop = Object.assign(document.createElement("button"), { textContent: "Stop", onclick: onStop });
    badge.append(text, stop);
    this.root.append(badge);
  }
}

/** Resolves with null after two seconds, so a stalled camera can't hang the calibration. */
function nextFrame(camera: Camera): Promise<Frame | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 2000);
    camera.onFrame = (frame) => {
      clearTimeout(timer);
      resolve(frame);
    };
  });
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
