import { expect, test } from "vitest";
import { BLOCKING, check, SAY, type Issue, type Point } from "./checks";

/** Someone standing well in a 9:16 picture: [x, y] for the points the checks look at. */
const STAND: Record<number, [number, number]> = {
  0: [0.5, 0.17], 11: [0.66, 0.3], 12: [0.36, 0.3], 15: [0.83, 0.51], 16: [0.17, 0.5], 23: [0.58, 0.53], 24: [0.44, 0.53],
  27: [0.58, 0.84], 28: [0.42, 0.84], 29: [0.57, 0.87], 30: [0.43, 0.87], 31: [0.6, 0.89], 32: [0.4, 0.89],
}; // prettier-ignore
const RATIO = 9 / 16;
function person(change: Record<number, [number, number]> = {}, move: (p: Point) => Point = (p) => p): Point[] {
  return Array.from({ length: 33 }, (_, i) => {
    const [x, y] = change[i] ?? STAND[i] ?? [0.5, 0.5];
    return move({ x, y, v: 1 });
  });
}
const zoom = (k: number, cy = 0.5) => (p: Point) => ({ ...p, x: 0.5 + (p.x - 0.5) * k, y: cy + (p.y - 0.5) * k });

test("a good stance passes", () => expect(check(person(), RATIO)).toBeNull());

const WRONG: [Issue, Point[] | null][] = [
  ["nobody", null],
  ["nobody", person({}, (p) => ({ ...p, v: 0.1 }))],
  ["head", person({}, (p) => ({ ...p, y: p.y - 0.12 }))],
  ["feet", person({}, (p) => ({ ...p, y: p.y + 0.13 }))],
  ["far", person({}, zoom(0.5))],
  ["turn", person({ 11: [0.53, 0.3], 12: [0.47, 0.3] })],
  ["lean", person({ 11: [0.66, 0.34], 12: [0.36, 0.28] })],
  ["arms", person({ 15: [0.6, 0.52], 16: [0.42, 0.52] })],
  ["legs", person({ 27: [0.52, 0.84], 28: [0.48, 0.84] })],
];
test.each(WRONG)("says so when something is off: %s", (issue, points) => {
  expect(check(points, RATIO)).toBe(issue);
  expect(SAY[issue].show.length).toBeGreaterThan(5);
  expect(SAY[issue].say).toMatch(/\.$/);
});

test("only a missing person, head or feet stops a reading", () => expect([...BLOCKING].sort()).toEqual(["feet", "head", "nobody"]));
