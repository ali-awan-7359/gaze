// Drives the built app in a real browser: npm run build && npm run test:e2e
// Set CHROMIUM to your browser's path, and DATABASE_URL to test against a real Postgres.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright-core";

const PORT = Number(process.env.PORT ?? 3217);
const BASE = `http://localhost:${PORT}`;
const only = process.argv[2];

// MediaPipe's own sample portrait, and its face model. Fetched once, not committed.
const CACHE = "node_modules/.cache/gaze";
const cached = async (name, url) => {
  const path = `${CACHE}/${name}`;
  if (!existsSync(path)) {
    const response = await fetch(url);
    assert.ok(response.ok, `couldn't fetch ${url}`);
    await mkdir(CACHE, { recursive: true });
    await writeFile(path, Buffer.from(await response.arrayBuffer()));
  }
  return path;
};
const FACE = await cached("face.jpg", "https://storage.googleapis.com/mediapipe-assets/portrait.jpg");
const MODEL = await cached("model.task", "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task");

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
  env: { ...process.env, GAZE_DATA: "memory://" },
  stdio: ["ignore", "pipe", "inherit"],
});
for await (const chunk of server.stdout) if (String(chunk).includes("Ready")) break;
server.stdout.resume();

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

/** What the browser complained about, printed only when a test fails. */
const messages = [];
/** Every server any page talked to. */
const hosts = new Set();

async function open(width = 1280, height = 800) {
  const context = await browser.newContext({ viewport: { width, height } });
  // The vision files come from disk, so a slow connection can't fail a test.
  const headers = { "access-control-allow-origin": "*" };
  await context.route("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@*/**", (route) =>
    route.fulfill({ headers, path: `node_modules/@mediapipe/tasks-vision/${new URL(route.request().url()).pathname.split("/").slice(4).join("/")}` }));
  await context.route("https://storage.googleapis.com/mediapipe-models/**", (route) => route.fulfill({ headers, path: MODEL }));
  context.on("request", (r) => /^https?:/.test(r.url()) && hosts.add(new URL(r.url()).hostname));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => /error|warning/.test(m.type()) && messages.push(`${m.type()}: ${m.text()}`));
  page.on("requestfailed", (r) => messages.push(`failed: ${r.url()} ${r.failure()?.errorText}`));
  return { page, errors, context };
}

const inked = (locator) => locator.evaluate((c) => {
  const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 20) n++;
  return n;
});

const tests = {
  async "mouse reading reaches the live dashboard"() {
    const { page, errors, context } = await open();
    const dash = await context.newPage();
    await dash.goto(`${BASE}/d/demo?source=pointer&screen=wide&path=/try`);
    await dash.getByText("Live. New reading").waitFor();
    await dash.getByText("No readers yet").waitFor();

    await page.goto(`${BASE}/try`);
    await page.getByRole("button", { name: "No webcam?" }).first().click();
    await page.getByRole("button", { name: "Follow my mouse" }).click();
    await page.getByText("Following your mouse").waitFor();
    // The mouse stays on the last one, so it must be the one expected to win.
    for (const [name, ms] of [["Skipping", 600], ["The blackout", 2600]]) {
      const el = page.locator(`[data-gaze="${name}"]`);
      await el.scrollIntoViewIfNeeded();
      const b = await el.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(ms);
    }
    // The open dashboard fills in without a reload, while the reader is still going.
    await dash.getByRole("row", { name: /The blackout.*1 of 1/ }).waitFor({ timeout: 8000 });
    assert.ok((await inked(dash.locator(".map canvas"))) > 50, "dashboard heatmap is blank");

    await page.getByRole("button", { name: "Stop" }).click();
    await page.getByRole("heading", { name: /“The blackout” held you longest/ }).waitFor();
    assert.ok((await inked(page.locator(".article-heat"))) > 50, "article heatmap is blank");
    assert.deepEqual(errors, []);
  },

  async "saying no sends nothing and never touches the camera"() {
    const { page } = await open();
    let sent = 0;
    page.on("request", (r) => /collect|mediapipe/.test(r.url()) && sent++);
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => { throw new Error("camera was opened"); }; });
    await page.goto(`${BASE}/try`);
    await page.getByRole("button", { name: "Use my webcam" }).click();
    await page.getByRole("button", { name: "No thanks" }).click();
    await page.getByRole("button", { name: "Use my webcam" }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(sent, 0);
  },

  async "a new site works from another origin, and only from its own"() {
    const { page, errors } = await open();
    let html = "";
    const other = createServer((_, res) => res.setHeader("content-type", "text/html").end(html)).listen(0);
    await once(other, "listening");
    const origin = `localhost:${other.address().port}`;
    await page.goto(`${BASE}/new`);
    await page.getByLabel("Web address").fill(origin);
    await page.getByRole("button", { name: "Add it" }).click();
    const secret = await page.getByRole("link", { name: "Your private results page" }).getAttribute("href");
    const snippet = await page.locator("pre").textContent();
    html = `<!doctype html><title>Shop</title><h1>Our shop</h1><p style="height:200px;background:#eee">Welcome</p>${snippet.replace("data-gaze-start", 'data-gaze-start="pointer"')}`;

    await page.goto(`http://${origin}/`);
    await page.getByRole("button", { name: "Help us" }).click();
    await page.getByRole("button", { name: "Follow my mouse" }).click();
    await page.getByText("Following your mouse").waitFor();
    const saved = page.waitForResponse((r) => r.url().includes("/api/collect") && r.request().postDataJSON().looks.length > 0);
    await page.mouse.move(300, 180);
    assert.equal((await saved).status(), 204);
    await page.goto(`${BASE}${secret}`);
    await page.getByRole("row", { name: /p 1/ }).waitFor();
    assert.deepEqual(errors, []);

    const id = snippet.match(/data-site="(\w+)"/)[1];
    const body = JSON.stringify({ site: id, path: "/", session: { id: crypto.randomUUID(), source: "webcam", errorPx: 1, vw: 1000, vh: 800 }, looks: [] });
    const post = (headers, b = body) => fetch(`${BASE}/api/collect`, { method: "POST", body: b, headers }).then((r) => r.status);
    assert.equal(await post({ origin: "https://evil.example" }), 403);
    assert.equal(await post({ origin: `http://${origin}` }), 204);
    assert.equal(await post({ origin: `http://${origin}` }, "{}"), 400);
    assert.equal((await fetch(`${BASE}/d/not-a-secret`)).status, 404);
    other.close();
  },

  async "webcam: tracks painted eyes that follow the dots"() {
    const { result, page } = await webcam(true);
    assert.equal(result, "tracking");
    await page.waitForTimeout(3500);
    await page.getByRole("button", { name: "Stop" }).click();
    const text = await page.getByText(/In the four test dots/).textContent();
    console.log("   ", text);
    const error = Number(text.match(/about (\d+)/)[1]);
    assert.ok(error < 200, `error was ${error}px`);
  },

  async "webcam: copes with glasses that reflect the screen"() {
    const { result, page } = await webcam(true, true);
    assert.notEqual(result, "rejected");
    assert.notEqual(result, "lost");
    if (result === "rough") await page.getByRole("button", { name: "Carry on anyway" }).click();
    await page.getByText("Following your eyes").waitFor();
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: "Stop" }).click();
    const text = await page.getByText(/In the four test dots/).textContent();
    console.log("   ", result, text);
    assert.ok(Number(text.match(/about (\d+)/)[1]) < 200, text);
  },

  async "webcam: turns away eyes that never move"() {
    const { result } = await webcam(false);
    assert.equal(result, "rejected");
  },

  async "fits a phone"() {
    const { page } = await open(375, 740);
    for (const path of ["/", "/try", "/new", "/d/demo"]) {
      await page.goto(BASE + path);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(over <= 0, `${path} is ${over}px too wide`);
    }
  },
};

/** Swaps the camera for a portrait whose irises are painted on, looking at the current dot. */
async function webcam(moving, glasses = false) {
  const { page, errors } = await open();
  const face = `data:image/jpeg;base64,${(await readFile(FACE)).toString("base64")}`;
  await page.addInitScript(({ face, moving, glasses }) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const image = new Image();
      image.src = face;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 640 });
      const ctx = canvas.getContext("2d");
      // Crop to the head. The eyes' places were read off the face model's own landmarks.
      const { crop, eyes } = window.portrait;
      const at = { x: 0.5, y: 0.5 };
      setInterval(() => {
        const host = [...document.querySelectorAll("div")].find((d) => d.shadowRoot);
        const dot = host?.shadowRoot.querySelector(".dot");
        if (moving && dot?.style.left) { at.x = parseFloat(dot.style.left) / innerWidth; at.y = parseFloat(dot.style.top) / innerHeight; }
        // Nobody sits perfectly still, and reflections slide over the lenses as the head moves.
        const now = performance.now() / 1000;
        const sway = { x: Math.sin(now * 0.9) * 3 + Math.sin(now * 2.3), y: Math.sin(now * 0.7 + 1) * 2 };
        ctx.setTransform(1, 0, 0, 1, sway.x, sway.y);
        ctx.drawImage(image, crop.x, crop.y, crop.s, crop.s, 0, 0, 640, 640);
        for (const e of eyes) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(e.x, e.y, e.w / 2, e.w * 0.2, e.tilt, 0, 7);
          ctx.clip();
          ctx.fillStyle = "#e9e4df";
          ctx.fillRect(e.x - e.w, e.y - e.w, e.w * 2, e.w * 2);
          // The camera isn't mirrored, so looking right on screen moves the iris left in the picture.
          const x = e.x - (at.x - 0.5) * e.w * 0.36;
          const y = e.y + (at.y - 0.5) * e.w * 0.16;
          ctx.fillStyle = "#4a3626";
          ctx.beginPath(); ctx.arc(x, y, e.w * 0.2, 0, 7); ctx.fill();
          ctx.fillStyle = "#050505";
          ctx.beginPath(); ctx.arc(x, y, e.w * 0.09, 0, 7); ctx.fill();
          ctx.restore();
          if (!glasses) continue;
          ctx.strokeStyle = "#1c1c1c";
          ctx.lineWidth = 5;
          ctx.strokeRect(e.x - e.w * 0.85, e.y - e.w * 0.5, e.w * 1.7, e.w * 1.15);
          ctx.fillStyle = "rgba(225, 238, 255, 0.8)";
          ctx.beginPath();
          ctx.ellipse(e.x + e.w * 0.16 - sway.x * 1.5, e.y - e.w * 0.06 - sway.y * 1.5, e.w * 0.17, e.w * 0.1, 0.2, 0, 7);
          ctx.fill();
        }
      }, 33);
      return canvas.captureStream(30);
    };
  }, { face, moving, glasses });
  await page.addInitScript((p) => { window.portrait = p; }, await findEyes(face));
  await page.goto(`${BASE}/try`);
  await page.getByRole("button", { name: "Use my webcam" }).click();
  const start = Date.now();
  await page.getByRole("button", { name: "Turn on my camera" }).click();
  await page.getByText(/That's a good spot|catching the light/).waitFor({ timeout: 60_000 }).catch(async (error) => {
    const shown = await page.getByRole("dialog").innerText().catch(() => "nothing");
    throw new Error(`never found the face. On screen: ${shown}`, { cause: error });
  });
  console.log(`    face found after ${((Date.now() - start) / 1000).toFixed(1)} s`);
  await page.getByRole("button", { name: "Start the dots" }).click();
  const result = await Promise.race([
    page.getByText("Following your eyes").waitFor({ timeout: 120_000 }).then(() => "tracking"),
    page.getByText("This will be a rough map").waitFor({ timeout: 120_000 }).then(() => "rough"),
    page.getByText("That didn't work well enough").waitFor({ timeout: 120_000 }).then(() => "rejected"),
    page.getByText("Lost sight of your eyes").waitFor({ timeout: 120_000 }).then(() => "lost"),
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(messages.filter((m) => m.includes("INFO:")), [], "the vision library's startup notes show up as errors");
  return { page, result };
}

let eyes;
/** Runs the face model on the portrait once to learn where to paint. */
function findEyes(face) {
  return (eyes ??= (async () => {
    const { page, context } = await open();
    await page.goto(BASE);
    const found = await page.evaluate(async (face) => {
      const cdn = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35";
      const { FaceLandmarker, FilesetResolver } = await import(`${cdn}/vision_bundle.mjs`);
      const model = await FaceLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${cdn}/wasm`), {
        baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" },
      });
      const image = new Image();
      image.src = face;
      await image.decode();
      const points = model.detect(image).faceLandmarks[0].map((p) => ({ x: p.x * image.width, y: p.y * image.height }));
      const s = Math.abs(points[454].x - points[234].x) * 2.2;
      const crop = { x: points[1].x - s / 2, y: points[1].y - s / 2, s };
      const eyes = [[33, 133], [362, 263]].map(([a, b]) => {
        const [p, q] = [points[a], points[b]];
        const k = 640 / s;
        return { x: ((p.x + q.x) / 2 - crop.x) * k, y: ((p.y + q.y) / 2 - crop.y) * k, w: Math.hypot(q.x - p.x, q.y - p.y) * k, tilt: Math.atan2(q.y - p.y, q.x - p.x) };
      });
      return { crop, eyes };
    }, face);
    await context.close();
    // This helper loads the vision library directly, so its startup notes aren't Gaze's.
    messages.length = 0;
    return found;
  })());
}

let failed = 0;
const run = async ([name, test]) => {
  const start = Date.now();
  try {
    await test();
    console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}\n${error.stack}\nBrowser said:\n${messages.slice(-15).join("\n")}`);
  }
};
const chosen = Object.entries(tests).filter(([name]) => !only || name.includes(only));
// The webcam tests take over a minute each on a CPU, so they run beside the quick ones.
const [slow, quick] = [chosen.filter(([n]) => n.startsWith("webcam")), chosen.filter(([n]) => !n.startsWith("webcam"))];
await Promise.all([...slow.map(run), (async () => { for (const t of quick) await run(t); })()]);
// The privacy promise: the site itself, and the two places the vision files come from.
const strangers = [...hosts].filter((h) => !["localhost", "cdn.jsdelivr.net", "storage.googleapis.com"].includes(h));
if (strangers.length) {
  failed++;
  console.log(`FAIL  something contacted ${strangers.join(", ")}`);
}
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
