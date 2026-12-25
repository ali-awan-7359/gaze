import { EyePictures, readEyes, type Eyes } from "./features.ts";

// Stay on 0.10. From 1.0 on, this library sends usage statistics to Google.
const VERSION = "0.10.35";
export const ASSETS = {
  wasm: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`,
  model: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
};
export type Assets = typeof ASSETS;

const SLOW_MS = 120;

/**
 * The vision library reports normal startup through console.error, which looks like a fault to
 * anyone with the console open. Real errors still get through.
 */
async function quietly<T>(start: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = (...args: unknown[]) => {
    if (!/^\s*(INFO:|[IW]\d{4} )/.test(String(args[0]))) original(...args);
  };
  try {
    return await start();
  } finally {
    console.error = original;
  }
}

export interface Frame {
  /** Null when there's no face, or the eyes are shut. */
  eyes: Eyes | null;
  /** How much of the eyes is blown out to white, 0 to 1. */
  glare: number;
  face: boolean;
  /** Width of the face as a fraction of the picture. */
  size: number;
  t: number;
}

/** Runs the camera and the face model. Every frame is read, measured and dropped, all in this tab. */
export class Camera {
  readonly video = document.createElement("video");
  onFrame: (frame: Frame) => void = () => {};
  onLost: () => void = () => {};
  private stream: MediaStream | null = null;
  private close = () => {};
  private running = false;

  async open(assets: Assets) {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("Camera needs https", "NotSupportedError");
    this.running = true;
    // Ask for the camera first, so nobody waits for a download only to say no.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    if (!this.running) return this.stop();
    this.stream.getVideoTracks()[0].addEventListener("ended", () => this.running && this.onLost());
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.srcObject = this.stream;

    const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(assets.wasm);
    const create = (delegate: "GPU" | "CPU") =>
      FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: assets.model, delegate },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
      });
    await this.video.play();
    const model = await quietly(async () => {
      const first = await create("GPU").catch(() => create("CPU"));
      // With graphics acceleration off, the "GPU" is emulated and can take seconds a frame, where the
      // CPU takes milliseconds. The first frame is always slow, so time the second.
      first.detectForVideo(this.video, performance.now());
      const start = performance.now();
      first.detectForVideo(this.video, start);
      if (performance.now() - start <= SLOW_MS) return first;
      first.close();
      const second = await create("CPU");
      second.detectForVideo(this.video, performance.now());
      return second;
    });
    this.close = () => model.close();
    if (!this.running) return this.stop();

    const pictures = new EyePictures();
    let last = -1;
    const read = () => {
      if (!this.running) return;
      if (this.video.currentTime !== last && this.video.videoWidth) {
        last = this.video.currentTime;
        const t = performance.now();
        const result = model.detectForVideo(this.video, t);
        const face = result.faceLandmarks[0];
        const matrix = result.facialTransformationMatrixes[0];
        const seen = face && matrix ? pictures.read(this.video, face) : null;
        this.onFrame({
          face: Boolean(face),
          eyes: seen ? readEyes(face, matrix.data, this.video.videoWidth / this.video.videoHeight, seen.picture) : null,
          glare: seen?.glare ?? 0,
          size: face ? Math.abs(face[454].x - face[234].x) : 0,
          t,
        });
      }
      requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  }

  stop() {
    this.running = false;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.video.srcObject = null;
    this.close();
    this.close = () => {};
  }
}
