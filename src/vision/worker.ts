/// <reference lib="webworker" />
import { PoseLandmarker } from "@mediapipe/tasks-vision";
// the body model's runtime is served from this site with everything else, never from a CDN
import runtime from "@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js?url";
import wasm from "@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm?url";
import { measure, readMeasureModel, type MeasureModel } from "../model/measure";
import { align, largest, type Aligned } from "./silhouette";
import type { Point } from "./checks";
import type { Sex } from "../body/rings";

export type Ask =
  | { do: "warm" }
  | { do: "pose"; image: ImageBitmap }
  | { do: "outline"; image: ImageBitmap; drawn: boolean }
  | { do: "measure"; outline: Aligned; sex: Sex; h: number; w: number };
export interface Outline {
  aligned: Aligned;
  points: Point[] | null;
  /** size of the picture the outline was found in */
  w: number;
  h: number;
}

// the runtime prints routine notes as if they were errors
const complain = console.error;
console.error = (...all: unknown[]) => {
  if (!String(all[0]).startsWith("INFO:")) complain(...all);
};

let pose: PoseLandmarker | null = null;
let model: MeasureModel | null = null;
let warming: Promise<void> | null = null;

/** Rough sizes in bytes, so there is something to count towards before the first byte arrives. */
const FILES = { [wasm]: 13.8e6, "/models/pose_landmarker_full.task": 9.4e6, "/models/measure.bin": 3.3e6 };
const ALL = Object.values(FILES).reduce((a, b) => a + b, 0);
const got: Record<string, number> = {};

async function download(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`could not load ${url}`);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let n = 0;
  for (const reader = r.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    n += value.length;
    got[url] = Math.min(n, FILES[url]);
    self.postMessage({ got: Object.values(got).reduce((a, b) => a + b, 0), all: ALL });
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function warm(): Promise<void> {
  warming ??= (async () => {
    const [code, body, girths] = await Promise.all([
      download(wasm),
      download("/models/pose_landmarker_full.task"),
      download("/models/measure.bin"),
    ]);
    self.postMessage({ got: ALL, all: ALL });
    model = readMeasureModel(girths.buffer);
    const wasmBinaryPath = URL.createObjectURL(new Blob([code], { type: "application/wasm" }));
    pose = await PoseLandmarker.createFromOptions(
      { wasmLoaderPath: runtime, wasmBinaryPath },
      {
        baseOptions: { modelAssetBuffer: body, delegate: "CPU" },
        runningMode: "IMAGE",
        numPoses: 1,
        outputSegmentationMasks: true,
      },
    );
    URL.revokeObjectURL(wasmBinaryPath);
  })();
  warming.catch(() => (warming = null));
  return warming;
}

/** The body model aborts on widths that are not a multiple of 4, so pictures are always redrawn first. */
function redraw(image: ImageBitmap, tallest: number): OffscreenCanvas {
  const s = Math.min(1, tallest / Math.max(image.width, image.height));
  const fit = (n: number) => Math.max(16, Math.round((n * s) / 16) * 16);
  const c = new OffscreenCanvas(fit(image.width), fit(image.height));
  c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
  return c;
}

function outline(image: ImageBitmap, drawn: boolean): Outline | null {
  const c = redraw(image, drawn ? 4096 : 1280);
  let points: Point[] | null = null;
  const on = new Uint8Array(c.width * c.height);
  if (drawn) {
    const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < on.length; i++) on[i] = px[i * 4] > 127 ? 1 : 0;
  } else {
    const r = pose!.detect(c);
    const mask = r.segmentationMasks?.[0];
    if (!mask || !r.landmarks[0]) return null;
    points = r.landmarks[0].map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 }));
    const a = mask.getAsFloat32Array();
    for (let i = 0; i < on.length; i++) on[i] = a[i] > 0.5 ? 1 : 0;
    r.close();
  }
  const aligned = align(largest({ w: c.width, h: c.height, on }));
  return aligned && { aligned, points, w: c.width, h: c.height };
}

self.onmessage = async (e: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = e.data;
  const t = performance.now();
  try {
    let out: unknown = null;
    await warm();
    if (ask.do === "pose") {
      const c = redraw(ask.image, 512);
      const r = pose!.detect(c);
      out = r.landmarks[0]?.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })) ?? null;
      r.close();
      ask.image.close();
    } else if (ask.do === "outline") {
      out = outline(ask.image, ask.drawn);
      ask.image.close();
    } else if (ask.do === "measure") out = measure(model!, ask.outline, ask.sex, ask.h, ask.w);
    self.postMessage({ id, out, ms: performance.now() - t });
  } catch (err) {
    self.postMessage({ id, err: String((err as Error)?.message ?? err) });
  }
};
