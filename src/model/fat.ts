import data from "./fat.json";
import type { Sex } from "../body/rings";

interface Net {
  mid: number;
  spread: number;
  lineW: number[];
  lineB: number[];
  aW: number[];
  aB: number[];
  bW: number[];
  bB: number[];
  outW: number[];
  outB: number[];
}
type Key = "age" | "height" | "weight" | "bmi" | "waist" | "waist_h" | "hip" | "hip_h";
export type Group = "asian" | "black" | "hispanic" | "mexican" | "white";
type Square = [[number, number], [number, number]];
interface Model {
  mid: Record<Key, number>;
  spread: Record<Key, number>;
  low: number;
  high: number;
  nets: Record<Sex, Net[]>;
  errors: {
    offset: Record<Sex, { waist: number; hip: number }>;
    moments: Square;
    noise: Square;
    scale: number;
    groups: Record<Sex, Record<Group, { n: number; bias: number; se: number }>>;
    bone: Record<Sex, number>;
  };
}
const M = data as unknown as Model;
/** Hips were only taped on people under 60, and they sharpen the estimate for women but not for men. */
const hipsHelp = (p: Person) => p.sex === "female" && p.age < 60;

export interface Person {
  sex: Sex;
  age: number;
  /** cm */
  h: number;
  /** kg */
  w: number;
}

function features(p: Person, waist: number, hip: number | null): number[] {
  const raw: [Key, number][] = [
    ["age", p.age],
    ["height", p.h],
    ["weight", p.w],
    ["bmi", p.w / (p.h / 100) ** 2],
    ["waist", waist],
    ["waist_h", waist / p.h],
    ["hip", hip ?? 0],
    ["hip_h", (hip ?? 0) / p.h],
  ];
  const x = raw.map(([k, v], i) => (i > 5 && hip === null ? 0 : Math.min(M.high, Math.max(M.low, (v - M.mid[k]) / M.spread[k]))));
  return [...x, hip === null ? 0 : 1];
}
const layer = (x: number[], w: number[], b: number[]) => b.map((c, o) => x.reduce((s, v, i) => s + v * w[o * x.length + i], c));
const tanh = (x: number[]) => x.map(Math.tanh);

/** Mean of the networks for this sex, and how widely real people spread around it. */
export function fatFromTape(p: Person, waist: number, hip: number | null): { fat: number; sd: number } {
  const x = features(p, waist, hip);
  let fat = 0;
  let variance = 0;
  const nets = M.nets[p.sex];
  for (const n of nets) {
    const [mean, log] = layer(tanh(layer(tanh(layer(x, n.aW, n.aB)), n.bW, n.bB)), n.outW, n.outB);
    fat += (layer(x, n.lineW, n.lineB)[0] + mean) * n.spread + n.mid;
    variance += Math.exp(Math.min(2, Math.max(-4, log))) * n.spread ** 2;
  }
  return { fat: fat / nets.length, sd: Math.sqrt(variance / nets.length) };
}

export interface Extras {
  /** the reader's own tape, in cm */
  waist?: number;
  group?: Group;
  /** how far a real scan was from Caliper's estimate at the time */
  shift?: number;
}
export interface Estimate {
  /** percent, as a clinic's DXA scanner would print it */
  fat: number;
  /** two people in three have their true number between these */
  low: number;
  high: number;
  /** the same body in the CDC's published tables */
  cdc: number;
  /** girths as a tape reads them, cm. The waist is the photo's, averaged with the reader's own if they gave one */
  waist: number;
  hip: number;
  /** typical difference between two photos of the same person, in points */
  repeat: number;
}
const along = (g: [number, number], m: Square) => g[0] * (m[0][0] * g[0] + m[0][1] * g[1]) + g[1] * (m[1][0] * g[0] + m[1][1] * g[1]);
/**
 * How far a waist people tape themselves is from one taped by a helper, as a standard deviation in cm: 95% limits
 * of agreement of 6.02 cm in 125 adults (Reidpath 2013, https://pmc.ncbi.nlm.nih.gov/articles/PMC3853577).
 */
const OWN_TAPE = 6.02 / 1.96;
/** And from their own second try: 0.76 inches at home (Barrios 2016, https://pmc.ncbi.nlm.nih.gov/articles/PMC4855335). */
const OWN_TWICE = 0.76 * 2.54;
/** Day-to-day wobble of the DXA scanner itself, points. */
const RESCAN = 1;

/** From the girths the outline network found to body fat, with every known source of error carried along. */
export function estimate(p: Person, photo: { waist: number; hip: number }, extra: Extras = {}): Estimate {
  const off = M.errors.offset[p.sex];
  const m = M.errors.moments;
  const n = M.errors.noise;
  const seen = photo.waist - off.waist;
  // A photo and a tape held by its owner are about equally far off, for different reasons. Each pulls by how sure it is.
  const tape = extra.waist === undefined ? 0 : m[0][0] / (m[0][0] + OWN_TAPE ** 2);
  const waist = seen + tape * ((extra.waist ?? seen) - seen);
  const hip = photo.hip - off.hip;
  const mixed = (photos: Square, own: number): Square => [
    [(1 - tape) ** 2 * photos[0][0] + (tape * own) ** 2, (1 - tape) * photos[0][1]],
    [(1 - tape) * photos[1][0], photos[1][1]],
  ];
  const use = hipsHelp(p) ? hip : null;
  const now = fatFromTape(p, waist, use);
  const slope: [number, number] = [
    (fatFromTape(p, waist + 1, use).fat - fatFromTape(p, waist - 1, use).fat) / 2,
    use === null ? 0 : (fatFromTape(p, waist, hip + 1).fat - fatFromTape(p, waist, hip - 1).fat) / 2,
  ];
  const wobble = along(slope, mixed(n, OWN_TWICE));
  let fat = now.fat - (extra.group ? M.errors.groups[p.sex][extra.group].bias : 0);
  let sd = Math.sqrt(now.sd ** 2 + along(slope, mixed(m, OWN_TAPE))) * M.errors.scale;
  if (extra.shift !== undefined) {
    // what makes this body unusual is now known, which leaves two photos' worth of wobble and the scanner's own
    fat += extra.shift;
    sd = Math.sqrt(2 * wobble + RESCAN ** 2);
  }
  fat = Math.min(65, Math.max(3, fat));
  return {
    fat,
    low: Math.max(2, fat - sd),
    high: fat + sd,
    cdc: fat + 0.05 * (100 - fat - M.errors.bone[p.sex]),
    waist,
    hip,
    repeat: Math.sqrt(2 * wobble),
  };
}
