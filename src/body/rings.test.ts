import { describe, expect, test } from "vitest";
import { LIMITS } from "../lib/units";
import { averageBody, ROWS, type Ring, type Sex } from "./rings";

const sizes = (["female", "male"] as Sex[]).flatMap((sex) =>
  Array.from({ length: 14 }, (_, i) => LIMITS.height[0] + i * 5).flatMap((h) => Array.from({ length: 13 }, (_, j) => LIMITS.weight[0] + j * 10).map((w) => ({ sex, h, w }))),
);
const of = (rings: Ring[], part: Ring["part"]) => rings.filter((r) => r.part === part);
const outside = (r: Ring) => r.x + r.a;
const inside = (r: Ring) => r.x - r.a;

describe("the average figure, at every height and weight the rulers allow", () => {
  test.each(sizes)("$sex, $h cm, $w kg", ({ sex, h, w }) => {
    const rings = averageBody(sex, h, w);
    const torso = of(rings, "torso");
    const arm = of(rings, "armR");
    const leg = of(rings, "legR");
    // no slice is missing between the head and the floor
    expect(new Set([...torso, ...leg].map((r) => r.row)).size).toBeGreaterThanOrEqual(ROWS - 1);
    for (const r of rings) expect(r.a).toBeGreaterThan(0);

    // arms grow out of the shoulder instead of floating beside it
    const shoulder = torso.find((r) => r.row === arm[0].row - 1)!;
    expect(Math.abs(outside(arm[0]) - shoulder.a)).toBeLessThan(0.02);
    for (const a of arm) expect(inside(a)).toBeGreaterThan(torso.find((r) => r.row === a.row)?.a ?? 0);

    // thighs carry on from the hips, without a step
    expect(outside(leg[0])).toBeLessThanOrEqual(torso.at(-1)!.a + 1e-9);
    for (let i = 1; i < 25; i++) expect(Math.abs(outside(leg[i]) - outside(leg[i - 1]))).toBeLessThan(0.02);
    // both sides match
    of(rings, "legL").forEach((l, i) => expect(l.x).toBeCloseTo(-leg[i].x, 9));
  });
});
