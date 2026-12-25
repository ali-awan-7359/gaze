import type { Area, Look, Source } from "./types.ts";

export interface Session {
  id: string;
  source: Source;
  errorPx: number;
  vw: number;
  vh: number;
}

/** What goes over the wire. This is all of it. */
export interface Payload {
  site: string;
  session: Session;
  path: string;
  layout?: { w: number; h: number; areas: Area[] };
  looks: Look[];
}

/** Batches looks and posts them every couple of seconds, and once more as the page closes. */
export class Transport {
  private looks: Look[] = [];
  private layout: Payload["layout"];
  private timer: ReturnType<typeof setInterval>;
  private bye = () => document.visibilityState === "hidden" && this.flush();

  constructor(
    private url: string,
    private site: string,
    private session: Session,
    private path: string,
    private onError: (error: Error) => void,
  ) {
    this.timer = setInterval(() => this.flush(), 2000);
    document.addEventListener("visibilitychange", this.bye);
  }

  page(path: string, layout: Payload["layout"]) {
    if (path !== this.path) this.flush();
    this.path = path;
    this.layout = layout;
  }

  add(looks: Look[]) {
    this.looks.push(...looks);
  }

  flush() {
    if (!this.looks.length && !this.layout) return;
    const body: Payload = { site: this.site, session: this.session, path: this.path, layout: this.layout, looks: this.looks.splice(0, 200) };
    this.layout = undefined;
    // text/plain avoids a CORS preflight, and keepalive lets the last batch outlive the page.
    fetch(this.url, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "text/plain" }, keepalive: true, credentials: "omit" })
      .then((r) => {
        if (!r.ok) throw new Error(`Gaze couldn't save (${r.status})`);
      })
      .catch(this.onError);
  }

  stop() {
    this.flush();
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.bye);
  }
}
