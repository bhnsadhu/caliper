import type { Cut } from "../body/scene";
import { traceBody, type Girths } from "../body/trace";
import type { Ring, Sex } from "../body/rings";
import { engine } from "../vision/engine";
import { BLOCKING, check, type Issue } from "../vision/checks";
import { mirror, type Aligned } from "../vision/silhouette";

export interface Shots {
  /** one photo, or several frames taken a moment apart */
  images: ImageBitmap[];
  /** from a front camera, which shows people their mirror image */
  mirrored: boolean;
  /** already an outline: white person on black */
  drawn: boolean;
}
export interface Capture {
  outline: Aligned;
  girths: Girths;
  rings: Ring[];
  cut: Cut;
  /** something was off, but not enough to refuse */
  note: Issue | null;
}
export class Refused extends Error {
  constructor(public issue: Issue) {
    super(issue);
  }
}

interface Seen {
  outline: Aligned;
  issue: Issue | null;
  cut: Cut;
}
/** A drawn outline is white on black, and on the stage only the white should show. */
function lift(image: ImageBitmap): Promise<ImageBitmap> {
  const el = document.createElement("canvas");
  el.width = image.width;
  el.height = image.height;
  const c = el.getContext("2d")!;
  c.drawImage(image, 0, 0);
  const d = c.getImageData(0, 0, el.width, el.height);
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i + 3] = d.data[i];
    d.data[i] = d.data[i + 1] = d.data[i + 2] = 255;
  }
  c.putImageData(d, 0, 0);
  return createImageBitmap(el);
}
async function look(image: ImageBitmap, drawn: boolean): Promise<Seen> {
  const { width, height } = image;
  const keep = drawn ? await lift(image) : await createImageBitmap(image);
  const { out } = await engine.outline(image, drawn);
  if (!out) throw new Refused("nobody");
  const { aligned, points, w, h } = out;
  const f = aligned.frame;
  const issue = drawn ? null : f.cutTop ? "head" : f.cutBottom ? "feet" : check(points, w / h);
  if (issue && BLOCKING.includes(issue)) throw new Refused(issue);
  const [sx, sy] = [width / w, height / h];
  return { outline: aligned, issue, cut: { image: keep, top: f.top * sy, tall: (f.bottom - f.top) * sy, centre: f.centre * sx, width, height, flip: false } };
}

/** Photos in, body out. Frames are measured one by one and averaged, which cancels some of the wobble. */
export async function analyse(shots: Shots, sex: Sex, h: number, w: number): Promise<Capture> {
  const seen: Seen[] = [];
  let refused = new Refused("nobody");
  for (const image of shots.images) {
    try {
      seen.push(await look(image, shots.drawn));
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      refused = e;
    }
  }
  if (!seen.length) throw refused;
  const girths = {} as Girths;
  for (const s of seen) {
    const { out } = await engine.measure(s.outline, sex, h, w);
    for (const k of Object.keys(out) as (keyof Girths)[]) girths[k] = (girths[k] ?? 0) + out[k] / seen.length;
  }
  const mid = seen[seen.length >> 1];
  const outline = shots.mirrored ? mirror(mid.outline) : mid.outline;
  return {
    outline,
    girths,
    rings: traceBody(outline, sex, h, w, girths),
    cut: { ...mid.cut, flip: shots.mirrored },
    note: mid.issue,
  };
}

/** Any picture file the browser can open, the right way up. */
export const openPhoto = (file: Blob) => createImageBitmap(file, { imageOrientation: "from-image" });
