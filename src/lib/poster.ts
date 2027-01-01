import { drawBody, type View } from "../body/draw";
import { BLUE, LOOK } from "../body/scene";
import { measuredRings } from "../body/trace";
import type { Ring } from "../body/rings";

export const POSTER = { w: 1080, h: 1350 };
export interface Poster {
  rings: Ring[];
  fat: number;
  low: number;
  high: number;
  /** leave the number out, so friends can guess */
  secret: boolean;
}
const LEFT = 64;

/** A 4:5 picture of your rings, drawn here and now. Nothing in it comes from the photo itself. */
export function paintPoster(c: CanvasRenderingContext2D, p: Poster, yaw: number, size = 1): void {
  const { w, h } = POSTER;
  c.setTransform(size, 0, 0, size, 0, 0);
  c.fillStyle = BLUE;
  c.fillRect(0, 0, w, h);
  const view: View = { cx: w * 0.655, top: 92, scale: 1120, yaw, pitch: 0.2 };
  const marks = new Map<Ring, number>();
  const at = measuredRings(p.rings);
  for (const k of ["waist", "hip"] as const) at.get(k)?.forEach((r) => marks.set(r, 1));
  drawBody(c, p.rings, view, { ...LOOK, width: Math.max(2, 0.55 / size) }, marks);

  c.fillStyle = "#ffffff";
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.letterSpacing = "-8px";
  c.font = "400 190px Archivo, sans-serif";
  c.fillText(p.secret ? "?%" : `${p.fat.toFixed(1)}%`, LEFT - 8, 232);
  c.letterSpacing = "0px";
  c.font = "400 36px Archivo, sans-serif";
  c.fillText(p.secret ? "body fat. Your guess?" : `body fat, likely ${Math.round(p.low)} to ${Math.round(p.high)}`, LEFT, 292);

  // the beam, with the jaws on the answer, or wide open when it is a secret
  const [x0, x1, y] = [LEFT, w - LEFT, h - 176];
  const x = (v: number) => x0 + (v / 60) * (x1 - x0);
  c.fillRect(x0, y, x1 - x0, 34);
  c.fillStyle = BLUE;
  for (let v = 1; v < 60; v++) c.fillRect(x(v) - 1.5, y, 3, v % 10 === 0 ? 34 : v % 5 === 0 ? 20 : 11);
  c.fillStyle = LOOK.mark;
  const [low, high] = p.secret ? [x0 + 18, x1 - 18] : [x(p.low), x(p.high)];
  for (const [at, side] of [
    [low, -1],
    [high, 1],
  ]) {
    c.beginPath();
    c.moveTo(at, y - 74);
    c.lineTo(at, y + 34);
    c.lineTo(at + side * 18, y + 34);
    c.lineTo(at + side * 18, y - 22);
    c.fill();
  }
  c.fillStyle = "#ffffff";
  c.font = "500 58px Archivo, sans-serif";
  c.letterSpacing = "-2px";
  c.fillText("caliper", LEFT - 3, h - 62);
  c.letterSpacing = "0px";
  c.textAlign = "right";
  c.font = "400 32px Archivo, sans-serif";
  c.fillText(location.host.startsWith("localhost") ? "caliper.bhanusadhu.com" : location.host, x1, h - 62);
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement("canvas");
  el.width = POSTER.w;
  el.height = POSTER.h;
  return [el, el.getContext("2d")!];
}

export async function posterPicture(p: Poster): Promise<File> {
  await document.fonts.ready;
  const [el, c] = canvas();
  paintPoster(c, p, 0.45);
  const blob = await new Promise<Blob | null>((done) => el.toBlob(done, "image/png"));
  if (!blob) throw new Error("no picture");
  return new File([blob], "caliper.png", { type: "image/png" });
}

const KINDS = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
const clipKind = () => (typeof MediaRecorder === "undefined" || !("captureStream" in HTMLCanvasElement.prototype) ? undefined : KINDS.find((k) => MediaRecorder.isTypeSupported(k)));
export const canClip = () => clipKind() !== undefined;

/** One slow turn as a short video, recorded straight from the canvas. */
export async function posterClip(p: Poster, seconds = 4): Promise<File> {
  await document.fonts.ready;
  const kind = clipKind()!;
  const [el, c] = canvas();
  paintPoster(c, p, 0);
  const rec = new MediaRecorder(el.captureStream(30), { mimeType: kind, videoBitsPerSecond: 8_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
  rec.start();
  const t0 = performance.now();
  await new Promise<void>((ok) => {
    const frame = (t: number) => {
      const u = (t - t0) / (seconds * 1000);
      paintPoster(c, p, Math.min(1, Math.max(0, u)) * 2 * Math.PI);
      if (u < 1) requestAnimationFrame(frame);
      else ok();
    };
    requestAnimationFrame(frame);
  });
  rec.stop();
  await done;
  const type = kind.split(";")[0];
  return new File([new Blob(parts, { type })], `caliper.${type === "video/mp4" ? "mp4" : "webm"}`, { type });
}

/** The phone's own share sheet where there is one, a download everywhere else. */
export async function hand(file: File): Promise<void> {
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
