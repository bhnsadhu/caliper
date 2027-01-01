import { averageBody, ROWS, type Ring, type Sex } from "./rings";
import { PAD, ROWS_IN, type Aligned } from "../vision/silhouette";

/** Girths in cm, as the measuring model names them. */
export interface Girths {
  chest: number;
  waist: number;
  hip: number;
  thigh: number;
  calf: number;
  bicep: number;
}
const SPAN = ROWS_IN - 2 * PAD;
/** Slices where a tape would go, as fractions of height from the top of the head. */
export const LEVEL = { chest: 0.283, waist: 0.395, hip: 0.482, thigh: 0.555, calf: 0.74 } as const;
export const rowAt = (level: number) => Math.min(ROWS - 1, Math.round(level * ROWS - 0.5));

type Run = [number, number];
/** Stretches of body along one row, with half-covered edge pixels counted as halves. */
function runs(px: Float32Array, off: number, w: number): Run[] {
  const out: Run[] = [];
  for (let x = 0; x < w; x++) {
    if (px[off + x] <= 0.5) continue;
    let e = x;
    while (e + 1 < w && px[off + e + 1] > 0.5) e++;
    const lo = x - (x > 0 ? px[off + x - 1] : 0) + (1 - px[off + x]);
    const hi = e + 1 + (e + 1 < w ? px[off + e + 1] : 0) - (1 - px[off + e]);
    if (hi - lo > 1.2) out.push([lo, hi]);
    x = e;
  }
  return out;
}
const mid = (r: Run) => (r[0] + r[1]) / 2;
const size = (r: Run) => r[1] - r[0];

/** Circumference of an ellipse from its half axes (Ramanujan). */
export function girth(a: number, b: number): number {
  const h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}
/** The half depth that gives an ellipse of half width `a` this circumference. */
export function depthFor(a: number, g: number): number {
  let lo = a * 0.3;
  let hi = a * 2.2;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (girth(a, m) < g) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
/**
 * Your rings. Widths come straight from your outline. Depths start from people your size and are then
 * set so that each measured ring has exactly the girth the outline network found.
 */
export function traceBody(front: Aligned, sex: Sex, h: number, w: number, g: Girths): Ring[] {
  const c = front.w / 2;
  const like = averageBody(sex, h, w);
  const core = like.filter((q) => q.part === "torso" || q.part === "legR");
  const typical = (r: number) => core.reduce((best, q) => (Math.abs(q.row - r) < Math.abs(best.row - r) ? q : best));
  const raw: Ring[] = [];
  let split = false;
  for (let r = 0; r < ROWS; r++) {
    const y = Math.floor(PAD + ((r + 0.5) / ROWS) * SPAN);
    const all = runs(front.px, y * front.w, front.w);
    if (!all.length) continue;
    const t = typical(r);
    const { z, b } = t;
    const put = (part: Ring["part"], q: Run, depth: number, zz = z) => raw.push({ row: r, part, x: (mid(q) - c) / SPAN, a: size(q) / 2 / SPAN, z: zz, b: depth });
    const over = all.find((q) => q[0] - 1 <= c && c <= q[1] + 1);
    let left: Run[];
    let right: Run[];
    // two stretches of about the same width are legs, even where the gap between them is off to one side
    const [wide, next] = [...all].sort((p, q) => size(q) - size(p));
    const legs = r >= ROWS * 0.47 && next && size(next) > 0.45 * size(wide);
    if (!split && over && !legs && (r < ROWS * 0.47 || size(over) / SPAN > 0.11)) {
      put("torso", over, b);
      left = all.filter((q) => q[1] < over[0]);
      right = all.filter((q) => q[0] > over[1]);
    } else {
      if (r < ROWS * 0.4) continue;
      split = true;
      const l = all.filter((q) => mid(q) < c).sort((p, q) => q[1] - p[1]);
      const k = all.filter((q) => mid(q) >= c).sort((p, q) => p[0] - q[0]);
      if (l[0]) put("legL", l[0], b);
      if (k[0]) put("legR", k[0], b);
      left = l.slice(1);
      right = k.slice(1);
    }
    const arm = (q: Run | undefined, part: Ring["part"]) => q && put(part, q, Math.min((size(q) / 2 / SPAN) * 0.82, 0.032), typical(30).z + 0.004 + Math.max(0, (r - 30) / ROWS) * 0.05);
    arm(left.sort((p, q) => size(q) - size(p))[0], "armL");
    arm(right.sort((p, q) => size(q) - size(p))[0], "armR");
  }
  // set depths so the measured rings have the measured girths, easing between them
  const at = (level: number, part: Ring["part"]) => raw.find((q) => q.row === rowAt(level) && q.part === part);
  const pins: [number, number][] = [];
  for (const [name, part] of [["chest", "torso"], ["waist", "torso"], ["hip", "torso"], ["thigh", "legR"], ["calf", "legR"]] as const) {
    const q = at(LEVEL[name], part);
    // the chest row still has the upper arms on it in most photos, so its girth cannot pin the depth
    if (!q || name === "chest") continue;
    const k = depthFor(q.a, g[name] / h) / q.b;
    pins.push([rowAt(LEVEL[name]), Math.min(1.7, Math.max(0.6, k))]);
  }
  const ease = (r: number) => {
    if (!pins.length) return 1;
    if (r <= pins[0][0]) return 1 + (pins[0][1] - 1) * Math.max(0, 1 - (pins[0][0] - r) / 22);
    for (let i = 1; i < pins.length; i++)
      if (r <= pins[i][0]) {
        const u = (r - pins[i - 1][0]) / (pins[i][0] - pins[i - 1][0]);
        return pins[i - 1][1] + (pins[i][1] - pins[i - 1][1]) * u;
      }
    return pins[pins.length - 1][1];
  };
  return raw.map((q) => (q.part === "armL" || q.part === "armR" ? q : { ...q, b: q.b * ease(q.row) }));
}

/** The rings a tape would go around, for highlighting. */
export function measuredRings(rings: Ring[]): Map<keyof Girths, Ring[]> {
  const out = new Map<keyof Girths, Ring[]>();
  const pick = (name: keyof Girths, row: number, parts: Ring["part"][]) => {
    const q = rings.filter((r) => r.row === row && parts.includes(r.part));
    if (q.length) out.set(name, q);
  };
  pick("chest", rowAt(LEVEL.chest), ["torso"]);
  pick("waist", rowAt(LEVEL.waist), ["torso"]);
  pick("hip", rowAt(LEVEL.hip), ["torso"]);
  pick("thigh", rowAt(LEVEL.thigh), ["legL", "legR"]);
  return out;
}
