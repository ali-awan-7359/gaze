# Gaze

<a href="https://gaze-roan-pi.vercel.app/try"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/reading-still.webp"><img src="docs/reading.webp" width="100%" alt="An eye reads the words 'See what people actually read' and leaves heat on each one"></picture></a>

**Reading heatmaps for any website, from an ordinary webcam.** Add one tag, let people opt in, and see which parts of a page they actually read. The video never leaves their browser.

[![CI](https://github.com/ali-awan-7359/gaze/actions/workflows/ci.yml/badge.svg)](https://github.com/ali-awan-7359/gaze/actions/workflows/ci.yml)

**[Try it on your own eyes](https://gaze-roan-pi.vercel.app/try)** · [See live results](https://gaze-roan-pi.vercel.app/d/demo) · [How I built it](https://ali-awan.vercel.app/work/gaze)

```html
<script type="module" src="https://your-gaze-address/sdk/gaze.js" data-site="your-site-id"></script>
<button data-gaze-start>Help us improve this page</button>
```

## Why

Page analytics can tell you someone opened a page, but not whether they read it. Gaze shows which paragraphs held people, and which ones they never reached.

It grew out of my [final year project](https://ali-awan.vercel.app/work/dyslexia-eye-tracking), which followed readers' eyes through a webcam to help detect dyslexia. That one could tell left from right. This one learns each reader's eyes, and measures how wrong it is before it counts anything.

## Try it

**[Open the live demo](https://gaze-roan-pi.vercel.app/try)**, or run it yourself:

```bash
npm install
npm run dev
```

Open http://localhost:3000/try, follow 17 dots and read a short article. Your heatmap appears on top of it. No webcam? There's a mouse mode.

![A heatmap drawn over the demo article](docs/heatmap.png)

There's nothing else to set up. Without a `DATABASE_URL`, Gaze runs an embedded Postgres in `.data/`.

## How it works

```mermaid
flowchart LR
  subgraph browser [In the reader's browser]
    cam[Webcam] --> mesh[Face landmarks] --> feat[Eye shape, eye picture, head pose] --> model[Their own ridge regression] --> fix[Fixations] --> area[Time per area]
  end
  area -- "areas and milliseconds" --> api[Ingest API] --> pg[(Postgres)] -- live stream --> dash[Dashboard]
```

1. **Find the eyes.** MediaPipe's face mesh gives 478 points. Gaze keeps where each iris sits between the corners of its eye, how open each eye is, the head's position and direction, and a tiny 10 by 5 grey picture of each eye. The iris is measured along the eye's own axis, so tilting your head doesn't read as looking up.
2. **Learn this person.** Thirteen dots train a ridge regression, written from scratch in [`ridge.ts`](packages/gaze/src/ridge.ts). Blinks and odd frames are thrown out first. It then tries three ways of reading the eyes, separately for left-right and up-down, and keeps what works best for this reader. It judges them by leaving out one whole dot at a time. Leaving out single frames would reward overfitting, because frames of the same dot are nearly identical.
3. **Measure the error.** Four more dots, never trained on, show how far off it is. If that barely beats always guessing the middle, the session is refused. If it's only rough, the reader is told so and can try again.
4. **Turn points into looks.** A One Euro filter removes jitter, then nearby points are grouped into fixations.
5. **Share out the time.** A webcam can't always tell two neighbouring paragraphs apart. Each look is treated as a blur as wide as the measured error, and every area gets the fraction of the blur that covers it.

![The live dashboard: a heatmap of the page beside a table of the time spent on each part](docs/dashboard.png)

The dashboard redraws the page from the position of its blocks and puts the heat on top. Looks are stored relative to their block, so readers with different window sizes add up properly.

The pictures here were made in mouse mode by a script, not by a real reader.

## Accuracy

Gaze is built to tell which **paragraph** you're on, not which word. Each session's measured error is shown to the reader and on the dashboard.

I haven't run a study with real people yet, so there's no headline accuracy figure here. The browser test uses a portrait with painted irises that follow the dots. That proves the pipeline works from camera to heatmap, but says nothing about how well it does on real eyes.

It works best with light on your face and your head fairly still.

**Glasses:** reflections can cover the iris, so Gaze also learns from the picture of the whole eye, which copes better. It warns you when your lenses are catching the light, and how to fix it. The browser tests include a face with glasses and reflections painted on.

## Privacy

- Until someone says yes, there is no camera, no vision model and nothing sent. Only the small tag itself loads.
- Video frames are read in the tab and dropped. They're never recorded or sent.
- What is sent: the page's path, the position of its blocks, its headings and any names you gave with `data-gaze`, the time spent on each block, the window size and the measured error. Body text is never sent. The exact shape is `Payload` in [`transport.ts`](packages/gaze/src/transport.ts).
- The vision library is pinned to 0.10.35, because later versions send usage statistics to Google. A browser test fails if anything contacts an unexpected server.
- No cookies, and a new random id for every session.
- The vision model downloads from jsDelivr and Google's servers. Use the `assets` option to host it yourself.

## Use it from code

```ts
import { startGaze } from "gaze-heatmap";

const gaze = await startGaze({
  site: "your-site-id",
  host: "https://your-gaze-address",
  onLook: (fixation, looks) => console.log(fixation.ms, looks),
});
gaze?.stop();
```

Leave out `site` and nothing is sent anywhere. Name the parts you care about with `data-gaze="Pricing"`, and hide parts with `data-gaze-ignore`. The package isn't on npm yet; for now it lives in [`packages/gaze`](packages/gaze).

## Deploy

On Vercel, import the repo, then add a Postgres database under Storage (Neon has a free plan). That sets `DATABASE_URL` for you. Redeploy once so it takes effect. The tables are created on first use. Without a database the demo still works, but nothing is saved.

## Tests

```bash
npm test            # the maths, the filters and the input checks
npm run build
npm run test:e2e    # a real browser, from the camera to the dashboard
```

## Limits

- A site's id is public, as with any analytics tag. Gaze checks where requests come from, but someone determined could still send made-up readings.
- A results link is its own password. There are no accounts yet, so a lost link can't be recovered.
- Resizing the window ends a webcam session, because the calibration no longer fits.

Built by [Muhammad Ali Awan](https://ali-awan.vercel.app). MIT licence.
