export type Source = "webcam" | "pointer";

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A part of the page that reading time is credited to. Coordinates are page pixels. */
export interface Area extends Rect {
  id: string;
  label: string;
  kind: "heading" | "text" | "media" | "other";
}

/** The eyes resting in one place. Coordinates are page pixels. */
export interface Fixation extends Point {
  ms: number;
}

/** One area's share of a fixation. `u` and `v` are the position inside the area, 0 to 1. */
export interface Look {
  area: string;
  u: number;
  v: number;
  ms: number;
}

export interface Accuracy {
  /** Average distance between where you looked and where Gaze thought you looked. */
  errorPx: number;
  /** Always guessing the middle of the check dots would score this. */
  baselinePx: number;
}
