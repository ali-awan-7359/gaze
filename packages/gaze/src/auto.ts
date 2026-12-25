/**
 * The script tag:
 *   <script type="module" src="https://your-gaze/sdk/gaze.js" data-site="abc123"></script>
 * Then any element with `data-gaze-start` starts it. Nothing else loads until it's clicked.
 */
const tag = document.querySelector<HTMLScriptElement>("script[data-site][src*='gaze.js']");
const site = tag?.dataset.site;
const host = new URL(import.meta.url).origin;
let busy = false;

document.addEventListener("click", async (event) => {
  const button = (event.target as Element | null)?.closest?.<HTMLElement>("[data-gaze-start]");
  if (!button || busy) return;
  busy = true;
  try {
    const { startGaze } = await import("./index.ts");
    const source = button.dataset.gazeStart === "pointer" ? "pointer" : "webcam";
    const gaze = await startGaze({ site, host, source, onStop: () => (busy = false), onError: (e) => console.warn(e.message) });
    if (!gaze) busy = false;
  } catch (error) {
    busy = false;
    console.warn("Gaze couldn't start", error);
  }
});
