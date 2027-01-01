import { describe, expect, test } from "vitest";
import fixtures from "../model/fixtures.json";
import { align, COLS_IN, findFrame, largest, mirror, PAD, ROWS_IN, type Mask } from "./silhouette";

function draw(w: number, h: number, inside: (x: number, y: number) => boolean): Mask {
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) on[y * w + x] = 1;
  return { w, h, on };
}
const post = (w: number, h: number, l: number, r: number, t: number, b: number) => draw(w, h, (x, y) => x >= l && x < r && y >= t && y < b);

/** Pictures are stored as [value, run length] pairs. */
function spread(runs: number[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  for (let i = 0; i < runs.length; i += 2) out.fill(runs[i], at, (at += runs[i + 1]));
  expect(at).toBe(size);
  return out;
}

describe("lining an outline up", () => {
  test.each(fixtures.pictures)("puts the pixels where the training code does: $sex, $h cm", ({ wide, tall, picture, outline }) => {
    const got = align({ w: wide, h: tall, on: spread(picture, wide * tall) })!;
    const want = spread(outline, ROWS_IN * COLS_IN);
    // Python rounds to steps of 1/255 along the way, so one step apart is the same
    const off = [...want].map((v, i) => Math.abs(got.px[i] * 255 - v)).filter((d) => d > 1.01);
    // a row whose middle falls exactly on an edge may go to either side: one of the nine samples under a few pixels
    expect(off.length).toBeLessThan(10);
    for (const d of off) expect(d).toBeLessThan(255 / 9 + 1);
  });
  test("head to feet always fills the same rows, whatever the picture's size", () => {
    for (const k of [1, 2.5, 6]) {
      const m = post(300 * k, 400 * k, 120 * k, 180 * k, 40 * k, 360 * k);
      const a = align(m)!;
      const middle = (y: number) => a.px[y * COLS_IN + COLS_IN / 2];
      expect(middle(PAD + 1)).toBe(1);
      expect(middle(ROWS_IN - PAD - 2)).toBe(1);
      expect(middle(0)).toBe(0);
      expect(middle(ROWS_IN - 1)).toBe(0);
      // 60 of 320 units wide
      let wide = 0;
      for (let x = 0; x < COLS_IN; x++) wide += a.px[128 * COLS_IN + x];
      expect(Math.abs(wide - (60 / 320) * (ROWS_IN - 2 * PAD))).toBeLessThan(0.75);
    }
  });
  test("centres on the upper body, not on an outstretched leg", () => {
    const m = draw(400, 400, (x, y) => y >= 20 && y < 380 && ((x >= 180 && x < 220) || (y > 300 && x >= 180 && x < 330)));
    expect(findFrame(m)!.centre).toBeCloseTo(200, 0);
  });
  test("notices a head or feet outside the picture", () => {
    expect(findFrame(post(200, 300, 80, 120, 0, 250))).toMatchObject({ cutTop: true, cutBottom: false });
    expect(findFrame(post(200, 300, 80, 120, 40, 300))).toMatchObject({ cutTop: false, cutBottom: true });
  });
  test("gives up on an empty or tiny shape", () => {
    expect(align(post(200, 200, 0, 0, 0, 0))).toBeNull();
    expect(align(post(200, 200, 90, 110, 90, 120))).toBeNull();
  });
  test("mirroring twice changes nothing", () => {
    const a = align(draw(200, 300, (x, y) => y > 10 && y < 290 && x > 80 && x < 100 + y / 6))!;
    expect(mirror(mirror(a)).px).toEqual(a.px);
    expect(mirror(a).px).not.toEqual(a.px);
  });
});

test("keeps the person and drops everybody else", () => {
  const both = draw(200, 200, (x, y) => (x > 40 && x < 80 && y > 10 && y < 190) || (x > 150 && x < 160 && y > 50 && y < 90) || (x === 5 && y === 5));
  const kept = largest(both);
  const count = (m: Mask) => m.on.reduce((a, b) => a + b, 0);
  expect(count(kept)).toBe(39 * 179);
  expect(kept.on[100 * 200 + 60]).toBe(1);
  expect(kept.on[70 * 200 + 155]).toBe(0);
});
