import { expect, test } from "vitest";
import fixtures from "./fixtures.json";
import report from "./report.json";
import { estimate, fatFromTape, type Person } from "./fat";
import type { Sex } from "../body/rings";

test.each(fixtures.fat)("gives the number the training code gives: $sex, $age, waist $waist, hip $hip", (f) => {
  const got = fatFromTape({ sex: f.sex as Sex, age: f.age, h: f.h, w: f.w }, f.waist, f.hip);
  expect(got.fat).toBeCloseTo(f.fat, 1);
  expect(got.sd).toBeCloseTo(f.sd, 1);
});

const PEOPLE: Person[] = [
  { sex: "male", age: 30, h: 178, w: 75 },
  { sex: "male", age: 65, h: 170, w: 95 },
  { sex: "female", age: 30, h: 165, w: 60 },
  { sex: "female", age: 70, h: 158, w: 80 },
];
test.each(PEOPLE)("a wider waist never means less fat: $sex $age", (p) => {
  let last = 0;
  for (let waist = 60; waist <= 140; waist += 2) {
    const { fat } = estimate(p, { waist, hip: 100 });
    expect(fat).toBeGreaterThanOrEqual(last - 0.05);
    last = fat;
  }
});

test.each(PEOPLE)("the range holds the number, and the CDC's scale reads higher: $sex $age", (p) => {
  const e = estimate(p, { waist: 90, hip: 102 });
  expect(e.low).toBeLessThan(e.fat);
  expect(e.high).toBeGreaterThan(e.fat);
  expect(e.high - e.low).toBeGreaterThan(4);
  expect(e.high - e.low).toBeLessThan(14);
  expect(e.cdc - e.fat).toBeGreaterThan(2);
  expect(e.cdc - e.fat).toBeLessThan(5);
});

test("a tape narrows the range and a real scan narrows it further", () => {
  const p = PEOPLE[0];
  const photo = estimate(p, { waist: 84, hip: 98 });
  const tape = estimate(p, { waist: 84, hip: 98 }, { waist: 84 });
  const scan = estimate(p, { waist: 84, hip: 98 }, { shift: -3 });
  const width = (e: { low: number; high: number }) => e.high - e.low;
  expect(width(tape)).toBeLessThan(width(photo));
  expect(width(scan)).toBeLessThan(width(tape));
  expect(scan.fat).toBeCloseTo(photo.fat - 3, 5);
});

test("a tape held by its owner counts about as much as the photo", () => {
  const p = PEOPLE[0];
  const shown = estimate(p, { waist: 84, hip: 98 }).waist;
  const { waist } = estimate(p, { waist: 84, hip: 98 }, { waist: shown + 10 });
  expect(waist - shown).toBeGreaterThan(4);
  expect(waist - shown).toBeLessThan(6);
  // and agreeing with it changes nothing but the range
  expect(estimate(p, { waist: 84, hip: 98 }, { waist: shown }).fat).toBeCloseTo(estimate(p, { waist: 84, hip: 98 }).fat, 9);
});

test("extreme bodies stay in the range of bodies", () => {
  for (const sex of ["male", "female"] as const)
    for (const [h, w, waist] of [[205, 40, 50], [140, 160, 175], [140, 40, 50], [205, 160, 90]]) {
      const e = estimate({ sex, age: 18, h, w }, { waist, hip: waist + 8 });
      expect(Number.isFinite(e.fat)).toBe(true);
      expect(e.fat).toBeGreaterThanOrEqual(3);
      expect(e.fat).toBeLessThanOrEqual(65);
    }
});

test("the published numbers are the ones the page shows", () => {
  expect(report.photo.all.miss).toBeLessThan(3.2);
  expect(report.photo.all.miss).toBeGreaterThan(report.both.all.miss);
  expect(report.both.all.miss).toBeGreaterThan(report.tape.all.miss);
  expect(report.photo.all.miss).toBeLessThan(report.bmi.all.fair);
  expect(report.dots.length).toBeGreaterThan(500);
});
