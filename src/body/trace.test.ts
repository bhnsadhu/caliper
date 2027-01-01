import { expect, test } from "vitest";
import fixtures from "../model/fixtures.json";
import { averageBody, ROWS, type Sex } from "./rings";
import { depthFor, girth, LEVEL, measuredRings, rowAt, traceBody, type Girths } from "./trace";
import { COLS_IN, ROWS_IN } from "../vision/silhouette";

test("an ellipse's depth can be found from its girth", () => {
  for (const [a, b] of [[10, 10], [18, 11], [9, 14]]) expect(depthFor(a, girth(a, b))).toBeCloseTo(b, 3);
  expect(girth(5, 5)).toBeCloseTo(10 * Math.PI, 6);
});

test.each([["female", 150, 45], ["female", 165, 68], ["female", 175, 120], ["male", 165, 55], ["male", 178, 93], ["male", 195, 150]] as const)("the average %s of %i cm and %i kg is one piece", (sex, h, w) => {
  const rings = averageBody(sex, h, w);
  for (const r of rings) {
    expect(Number.isFinite(r.a + r.b + r.x + r.z)).toBe(true);
    expect(r.a).toBeGreaterThan(0);
  }
  const torso = rings.filter((r) => r.part === "torso");
  const arms = rings.filter((r) => r.part === "armR");
  expect(torso[0].row).toBeLessThan(3);
  // the shoulder line runs straight on into the arms
  const last = torso.find((r) => r.row === arms[0].row - 1)!;
  expect(Math.abs(arms[0].x + arms[0].a - last.a)).toBeLessThan(0.02);
  // nothing overlaps
  for (const a of arms) {
    const t = torso.find((r) => r.row === a.row);
    if (t) expect(a.x - a.a).toBeGreaterThan(t.a);
  }
});

test("more weight at the same height means a bigger waist", () => {
  const waist = (w: number) => {
    const r = averageBody("male", 178, w).find((q) => q.row === rowAt(LEVEL.waist) && q.part === "torso")!;
    return girth(r.a, r.b) * 178;
  };
  expect(waist(70)).toBeLessThan(waist(85));
  expect(waist(85)).toBeLessThan(waist(110));
  expect(waist(85)).toBeGreaterThan(80);
  expect(waist(85)).toBeLessThan(105);
});

test.each(fixtures.outlines)("a traced body has the girths that were measured: $sex, $h cm", (f) => {
  const px = new Float32Array(ROWS_IN * COLS_IN);
  for (let i = 0, at = 0; i < f.outline.length; at += f.outline[i + 1], i += 2) px.fill(f.outline[i] / 255, at, at + f.outline[i + 1]);
  const outline = { w: COLS_IN, px, frame: { top: 0, bottom: 0, centre: 0, scale: 1, cutTop: false, cutBottom: false } };
  const g = f.girths as unknown as Girths;
  const rings = traceBody(outline, f.sex as Sex, f.h, f.w, g);
  expect(new Set(rings.map((r) => r.row)).size).toBeGreaterThan(ROWS * 0.95);
  const at = measuredRings(rings);
  for (const k of ["waist", "hip"] as const) expect(Math.abs(girth(at.get(k)![0].a, at.get(k)![0].b) * f.h - g[k])).toBeLessThan(4);
});
