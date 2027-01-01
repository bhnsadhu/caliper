import data from "./mannequin.json";

/**
 * A body as a stack of horizontal rings, one set per slice from the head (row 0) to the floor.
 * Every length is a fraction of the person's height, so one unit is always "one of you".
 */
export const ROWS = 96;
export type Part = "torso" | "armL" | "armR" | "legL" | "legR";
export interface Ring {
  row: number;
  part: Part;
  /** centre, left to right */
  x: number;
  /** half width, left to right */
  a: number;
  /** centre, back to front */
  z: number;
  /** half depth, back to front */
  b: number;
}
export type Sex = "male" | "female";

type Coef = number[] | null;
interface Shape {
  ref: { h: number; w: number };
  torso: Coef[];
  arm: Coef[];
  leg: Coef[];
  depth: Coef[];
  cz: Coef[];
  armx: (number | null)[];
  legx: (number | null)[];
}
const SHAPES = data as unknown as Record<Sex, Shape>;

/** The same six terms the training scripts fit with. Past the sizes people were scanned at, the nearest believable weight stands in. */
export function sizeTerms(h: number, weight: number): number[] {
  const square = (h / 100) ** 2;
  const w = Math.min(50 * square, Math.max(15 * square, weight));
  return [1, h / 170, w / 75, (w / 75) ** 2, w / (h / 100) ** 2 / 25, (h / 170) * (w / 75)];
}
const dot = (c: number[], t: number[]) => c.reduce((s, v, i) => s + v * t[i], 0);

/** Rows under the armpit where some people's arms still touch the chest, so its width can't be trusted. */
const TOUCHING = 8;

/** The average body of real people at this sex, height (cm) and weight (kg), standing with arms out. */
export function averageBody(sex: Sex, h: number, w: number): Ring[] {
  const s = SHAPES[sex];
  const t = sizeTerms(h, w);
  const t0 = sizeTerms(s.ref.h, s.ref.w);
  const at = (c: Coef, terms = t, min = 0.006) => (c ? Math.max(min, dot(c, terms)) : null);
  const armpit = s.arm.findIndex((c, r) => c && s.armx[r] !== null);
  const crotch = s.leg.findIndex((c, r) => c && s.legx[r] !== null);
  /** how much wider the trunk is here than on the body the arms were placed for */
  const wider = (r: number) => at(s.torso[r])! - at(s.torso[r], t0)!;
  const shoulders = wider(armpit - 5);
  const out: Ring[] = [];
  for (let r = 0; r < ROWS; r++) {
    const depth = at(s.depth[r]) ?? 0.03;
    const z = s.cz[r] ? dot(s.cz[r]!, t) : 0;
    const torso = at(s.torso[r]);
    const legX = s.legx[r];
    const armX = s.armx[r];
    const leg = at(s.leg[r]);
    if (leg !== null && legX !== null) {
      const was = at(s.leg[r], t0)!;
      const x = Math.max(leg * 0.98, legX + (leg - was) * 0.8);
      out.push({ row: r, part: "legL", x: -x, a: leg, z, b: depth }, { row: r, part: "legR", x, a: leg, z, b: depth });
    } else if (torso !== null) out.push({ row: r, part: "torso", x: 0, a: torso, z, b: depth });
    const arm = at(s.arm[r]);
    if (arm !== null && armX !== null) {
      // at the armpit the outside of the arm is the outside of the shoulder; further down the arm hangs clear of the trunk
      const thicker = arm - at(s.arm[r], t0)!;
      const clear = wider(Math.min(crotch - 1, Math.max(r, armpit + TOUCHING)));
      const hang = Math.min(1, (r - armpit) / TOUCHING);
      const x = armX + (1 - hang) * (shoulders - thicker) + hang * (Math.max(0, clear) * 0.85 + thicker);
      const b = Math.min(arm * 0.82, 0.03);
      const az = (s.cz[30] ? dot(s.cz[30]!, t) : 0) + 0.004 + Math.max(0, (r - 30) / ROWS) * 0.05;
      out.push({ row: r, part: "armL", x: -x, a: arm, z: az, b }, { row: r, part: "armR", x, a: arm, z: az, b });
    }
  }
  return joinLegs(joinArms(out));
}

/** Thighs that touch were traced as one, which flares them out on heavier bodies. This carries the hip line down instead. */
function joinLegs(rings: Ring[]): Ring[] {
  const right = rings.filter((r) => r.part === "legR");
  const left = new Map(rings.filter((r) => r.part === "legL").map((r) => [r.row, r]));
  let edge = rings.filter((r) => r.part === "torso").at(-1)?.a ?? 1;
  for (const [i, q] of right.slice(0, 25).entries()) {
    edge = Math.min(edge + (i < 11 ? 0 : 0.003), q.x + q.a);
    const inside = Math.max(0.002, q.x - q.a);
    q.a = (edge - inside) / 2;
    q.x = (edge + inside) / 2;
    Object.assign(left.get(q.row)!, { a: q.a, x: -q.x });
  }
  return rings;
}

/**
 * People's arms part from the body at different heights, which leaves a notch under the average shoulder.
 * This carries the shoulder line down to where the arms start and tucks the chest in between them.
 */
function joinArms(rings: Ring[]): Ring[] {
  const torso = new Map(rings.filter((r) => r.part === "torso").map((r) => [r.row, r]));
  const arms = rings.filter((r) => r.part === "armR");
  const first = arms[0];
  if (!first) return rings;
  let wide = first.row - 1;
  for (let r = first.row - 10; r < first.row; r++) if ((torso.get(r)?.a ?? 0) > (torso.get(wide)?.a ?? 0)) wide = r;
  const to = first.x + first.a;
  for (const [row, r] of torso) if (row < first.row) r.a = Math.min(r.a, to);
  const from = torso.get(wide)?.a ?? 0;
  for (let r = wide + 1; r < first.row; r++) {
    const t = torso.get(r);
    if (t) t.a = from + ((to - from) * (r - wide)) / (first.row - wide);
  }
  for (const q of arms) {
    const t = torso.get(q.row);
    if (t) t.a = Math.min(t.a, q.x - q.a - 0.002);
  }
  return rings;
}
