import type { Area, Fixation, Look, Rect } from "./types.ts";

const DEFAULT = "h1,h2,h3,h4,p,ul,ol,pre,blockquote,table,form,img,video,figure,button";

const kindOf = (tag: string): Area["kind"] =>
  /^h\d$/.test(tag) ? "heading" : /^(img|video|figure|svg|canvas)$/.test(tag) ? "media" : /^(p|ul|ol|pre|blockquote|table)$/.test(tag) ? "text" : "other";

/**
 * Finds the parts of the page to credit. Anything marked `data-gaze="Name"` wins; the rest are
 * ordinary blocks. Areas never nest, so no moment is counted twice.
 */
export function findAreas(root: ParentNode = document, selector = DEFAULT): Area[] {
  const areas: Area[] = [];
  const taken = new Set<Element>();
  const counts = new Map<string, number>();
  for (const el of root.querySelectorAll<HTMLElement>(`[data-gaze],${selector}`)) {
    if (el.closest("[data-gaze-ignore]")) continue;
    let parent = el.parentElement;
    while (parent && !taken.has(parent)) parent = parent.parentElement;
    if (parent) continue;
    const name = el.dataset.gaze;
    // A named area inside this block is more specific, so step aside for it.
    if (!name && el.querySelector("[data-gaze]")) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 8 || box.height < 8) continue;
    taken.add(el);
    const tag = el.tagName.toLowerCase();
    const base = name || tag;
    const nth = (counts.get(base) ?? 0) + 1;
    counts.set(base, nth);
    const kind = kindOf(tag);
    // Only headings and names you chose are sent. Body text could hold something private.
    const label = name || (kind === "heading" ? (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60) : "") || `${tag} ${nth}`;
    areas.push({
      id: name && nth === 1 ? name : `${base}-${nth}`,
      label,
      kind,
      x: Math.round(box.left + scrollX),
      y: Math.round(box.top + scrollY),
      w: Math.round(box.width),
      h: Math.round(box.height),
    });
  }
  return areas;
}

/** Error function, Abramowitz and Stegun 7.1.26. Good to about 1e-7. */
export function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x < 0 ? -y : y;
}

/** The chance a look landed inside `r`, when we only know it to within `sigma` pixels. */
export function overlap(p: { x: number; y: number }, r: Rect, sigma: number): number {
  const s = sigma * Math.SQRT2;
  const across = (from: number, to: number, at: number) => (erf((to - at) / s) - erf((from - at) / s)) / 2;
  return across(r.x, r.x + r.w, p.x) * across(r.y, r.y + r.h, p.y);
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const round = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Shares a fixation out over the areas it could have landed on. A webcam can't tell two
 * neighbouring paragraphs apart for certain, so each gets time in proportion to its odds.
 * Whatever fell between areas is dropped, not forced onto the nearest one.
 */
export function credit(fixation: Fixation, areas: Area[], sigma: number): Look[] {
  const looks: Look[] = [];
  for (const area of areas) {
    const p = overlap(fixation, area, sigma);
    if (p < 0.05) continue;
    looks.push({
      area: area.id,
      u: round(clamp((fixation.x - area.x) / area.w)),
      v: round(clamp((fixation.y - area.y) / area.h)),
      ms: Math.round(fixation.ms * p),
    });
  }
  return looks;
}

/** Mean radial error of a round 2D Gaussian is sigma·√(π/2). */
export const sigmaFromError = (errorPx: number) => Math.max(12, errorPx / Math.sqrt(Math.PI / 2));
