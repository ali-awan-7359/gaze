import { credit, findAreas, sigmaFromError } from "./areas.ts";
import { ASSETS, Camera, type Assets } from "./camera.ts";
import { Fixations, OneEuro } from "./smooth.ts";
import { Transport, type Session } from "./transport.ts";
import type { Accuracy, Area, Fixation, Look, Point, Source } from "./types.ts";
import { Ui, type Calibration } from "./ui.ts";

export { drawHeat, ON_BLACK, ON_WHITE, type HeatPoint, type Ramp } from "./heat.ts";
export type { Payload } from "./transport.ts";
export type { Accuracy, Area, Fixation, Look, Point, Source };

export interface GazeOptions {
  /** Your site's id. Leave it out and nothing is sent anywhere. */
  site?: string;
  /** Where to send looks, e.g. "https://gaze.example.com". */
  host?: string;
  /** "pointer" follows the mouse instead, for people without a webcam. */
  source?: Source;
  /** CSS selector for the blocks to credit, in place of the default headings, text and images. */
  areas?: string;
  /** Host the vision model yourself. */
  assets?: Partial<Assets>;
  /** Where people are looking, in viewport pixels, about 30 times a second. */
  onPoint?: (point: Point) => void;
  /** Each time the eyes rest somewhere, in page pixels, with the areas it was credited to. */
  onLook?: (fixation: Fixation, looks: Look[]) => void;
  onStop?: () => void;
  onError?: (error: Error) => void;
}

export interface Gaze {
  accuracy: Accuracy | null;
  areas(): Area[];
  stop(): void;
}

/** How close the pointer is taken to be to the eyes, in pixels. It's only a stand-in. */
const POINTER_ERROR = 40;
/** Error as a share of what always guessing the middle would score. */
const ROUGH = 0.4;
const USELESS = 0.75;

/**
 * Asks for consent, turns on the camera, calibrates, and starts following the reader's eyes.
 * Resolves to null if they say no at any step.
 */
export async function startGaze(options: GazeOptions = {}): Promise<Gaze | null> {
  const source = options.source ?? "webcam";
  const ui = new Ui();
  const camera = source === "webcam" ? new Camera() : null;
  const quit = () => {
    camera?.stop();
    ui.destroy();
    return null;
  };

  const sent = options.site
    ? "What gets sent: the shape of this page, which parts you looked at, and for how long. No name, no cookies."
    : "Nothing is sent anywhere. It all stays in this tab.";
  const yes = camera
    ? await ui.ask("Can this page see where you look?", [
        "Your webcam is used to work out which parts of the page you read. The video is processed in this tab, and is never recorded or sent.",
        sent,
      ], ["Turn on my camera", "No thanks"])
    : await ui.ask("Can this page follow your mouse?", ["Your mouse stands in for your eyes, so point at what you're reading.", sent], ["Follow my mouse", "No thanks"]);
  if (yes !== 0) return quit();

  let calibration: Calibration | null = null;
  let accuracy: Accuracy | null = null;
  if (camera) {
    while (!calibration) {
      try {
        ui.message("Getting ready", "Say yes to the camera if your browser asks. The first time, this downloads about 15 MB.");
        if (!camera.video.srcObject) await camera.open({ ...ASSETS, ...options.assets });
        if (!(await ui.position(camera))) return quit();
        const result = await ui.calibrate(camera);
        if (!result) return quit();
        accuracy = result.accuracy;
        const { errorPx, baselinePx } = accuracy;
        const why = result.glare
          ? "Your glasses were catching the light, which hides your eyes. Tilt your screen or your head a little, or turn off a lamp in front of you."
          : "More light on your face, sitting closer and keeping your head still all help.";
        // If it barely beats a fixed guess, a heatmap from it would be made up.
        if (errorPx > baselinePx * USELESS) {
          if ((await ui.ask("That didn't work well enough", [`Gaze was off by about ${errorPx} pixels, too far to say what you're reading.`, why], ["Try again", "Leave it"])) !== 0) return quit();
          continue;
        }
        if (errorPx > baselinePx * ROUGH) {
          const next = await ui.ask("This will be a rough map", [`Gaze was off by about ${errorPx} pixels. It can tell the top of a page from the bottom, but it will mix up neighbouring paragraphs.`, why], ["Try the dots again", "Carry on anyway", "Leave it"]);
          if (next === 2) return quit();
          if (next === 0) continue;
        }
        calibration = result;
      } catch (error) {
        const [title, text] = explain(error);
        camera.stop();
        if ((await ui.ask(title, [text], ["Try again", "Leave it"])) !== 0) return quit();
      }
    }
  }

  const errorPx = accuracy?.errorPx ?? POINTER_ERROR;
  const sigma = sigmaFromError(errorPx);
  let areas = findAreas(document, options.areas);
  let transport: Transport | null = null;
  if (options.site) {
    const session: Session = { id: crypto.randomUUID(), source, errorPx, vw: innerWidth, vh: innerHeight };
    const host = (options.host ?? location.origin).replace(/\/$/, "");
    transport = new Transport(`${host}/api/collect`, options.site, session, location.pathname, options.onError ?? (() => {}));
  }

  // Pages move: images load, menus open, single-page apps change route.
  let shape = "";
  const measure = () => {
    areas = findAreas(document, options.areas);
    const next = location.pathname + JSON.stringify(areas);
    if (next === shape) return;
    shape = next;
    const { scrollWidth: w, scrollHeight: h } = document.documentElement;
    transport?.page(location.pathname, { w, h, areas: areas.slice(0, 300) });
  };
  measure();

  const fixations = new Fixations(Math.max(40, sigma), (fixation) => {
    const looks = credit(fixation, areas, sigma);
    transport?.add(looks);
    options.onLook?.(fixation, looks);
  });
  const push = (p: Point, t: number) => {
    options.onPoint?.(p);
    // Page pixels, so a line stays one line while the page scrolls under the eyes.
    fixations.push({ x: p.x + scrollX, y: p.y + scrollY }, t);
  };

  const cleanup: (() => void)[] = [];
  const timer = setInterval(measure, 1000);
  cleanup.push(() => clearInterval(timer));

  if (camera && calibration) {
    const x = new OneEuro();
    const y = new OneEuro();
    const { model, shut } = calibration;
    camera.onFrame = (frame) => {
      if (!frame.eyes || frame.eyes.open < shut) return;
      const p = model.predict(frame.eyes);
      push({ x: x.next(within(p.x, innerWidth), frame.t), y: y.next(within(p.y, innerHeight), frame.t) }, frame.t);
    };
  } else {
    let mouse: Point | null = null;
    const move = (e: PointerEvent) => (mouse = { x: e.clientX, y: e.clientY });
    const leave = () => (mouse = null);
    addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    const tick = setInterval(() => mouse && document.visibilityState === "visible" && push(mouse, performance.now()), 33);
    cleanup.push(() => {
      removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      clearInterval(tick);
    });
  }

  let stopped = false;
  const gaze: Gaze = {
    accuracy,
    areas: () => areas,
    stop() {
      if (stopped) return;
      stopped = true;
      fixations.flush();
      transport?.stop();
      cleanup.forEach((f) => f());
      camera?.stop();
      ui.destroy();
      options.onStop?.();
    },
  };
  if (camera) {
    camera.onLost = gaze.stop;
    // The calibration is for this window size. After a real resize it would point at the wrong things.
    const width = innerWidth;
    const resize = () => Math.abs(innerWidth - width) > 80 && gaze.stop();
    addEventListener("resize", resize);
    cleanup.push(() => removeEventListener("resize", resize));
  }
  ui.badge(camera ? "Following your eyes" : "Following your mouse", gaze.stop);
  return gaze;
}

/** Lets a look fall just off the window, but not miles away. */
const within = (v: number, size: number) => Math.max(-0.15 * size, Math.min(1.15 * size, v));

function explain(error: unknown): [title: string, text: string] {
  const name = error instanceof Error ? error.name : "";
  if (error instanceof Error && error.message === "face-lost") return ["Lost sight of your eyes", "Keep your face in view, and take off anything covering your eyes. Then try again."];
  if (name === "NotAllowedError") return ["The camera is blocked", "Allow the camera for this site in your browser's address bar, then try again."];
  if (name === "NotFoundError") return ["No camera found", "Plug one in, or open this page on your phone."];
  if (name === "NotReadableError") return ["The camera is busy", "Another app is using it. Close that app, then try again."];
  if (name === "NotSupportedError") return ["No camera access here", "Browsers only share the camera with pages on https."];
  return ["Couldn't start the eye tracking", "The vision model didn't load. Check your connection, then try again."];
}
