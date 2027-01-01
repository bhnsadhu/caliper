import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import fixtures from "./fixtures.json";
import { measure, readMeasureModel, type AllGirths } from "./measure";
import { align, COLS_IN, mirror, ROWS_IN, type Aligned } from "../vision/silhouette";
import type { Sex } from "../body/rings";

const file = readFileSync("src/model/measure.bin");
const model = readMeasureModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

/** Outlines are stored as [value, run length] pairs. */
function spread(runs: number[], size: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < runs.length; i += 2) for (let n = 0; n < runs[i + 1]; n++) out.push(runs[i]);
  expect(out.length).toBe(size);
  return out;
}
const unpack = (runs: number[]): Aligned => ({
  w: COLS_IN,
  px: Float32Array.from(spread(runs, ROWS_IN * COLS_IN), (v) => v / 255),
  frame: { top: 0, bottom: 0, centre: 0, scale: 1, cutTop: false, cutBottom: false },
});

test.each(fixtures.outlines)("gives the girths the training code gives: $sex, $h cm, $w kg", (f) => {
  const got = measure(model, unpack(f.outline), f.sex as Sex, f.h, f.w);
  for (const [name, cm] of Object.entries(f.girths)) expect(Math.abs(got[name] - cm), name).toBeLessThan(0.08);
});

test.each(fixtures.pictures)("goes from a raw picture to the same centimetres as the training code: $sex, $h cm, $w kg", (f) => {
  const outline = align({ w: f.wide, h: f.tall, on: Uint8Array.from(spread(f.picture, f.wide * f.tall)) })!;
  const got = measure(model, outline, f.sex as Sex, f.h, f.w);
  for (const [name, cm] of Object.entries(f.girths)) expect(Math.abs(got[name] - cm), name).toBeLessThan(0.08);
});

test("does not care which way round the person was photographed", () => {
  const f = fixtures.outlines[0];
  const a = unpack(f.outline);
  const one = measure(model, a, "male", f.h, f.w);
  const two = measure(model, mirror(a), "male", f.h, f.w);
  for (const k of Object.keys(one) as (keyof AllGirths)[]) expect(two[k]).toBeCloseTo(one[k], 3);
});

test("reads a picture at any size the same way", () => {
  // the same outline drawn at two and three times the size, then lined up again
  const f = fixtures.outlines[1];
  const a = unpack(f.outline);
  const at = (n: number) => {
    const on = new Uint8Array(ROWS_IN * n * COLS_IN * n);
    for (let y = 0; y < ROWS_IN * n; y++) for (let x = 0; x < COLS_IN * n; x++) on[y * COLS_IN * n + x] = a.px[Math.floor(y / n) * COLS_IN + Math.floor(x / n)] > 0.5 ? 1 : 0;
    return measure(model, align({ w: COLS_IN * n, h: ROWS_IN * n, on })!, f.sex as Sex, f.h, f.w);
  };
  const [two, three] = [at(2), at(3)];
  expect(Math.abs(two.waist - three.waist)).toBeLessThan(0.5);
  expect(Math.abs(two.waist - f.girths.waist)).toBeLessThan(1.5);
});
