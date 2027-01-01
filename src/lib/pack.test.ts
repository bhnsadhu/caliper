import { expect, test } from "vitest";
import { averageBody } from "../body/rings";
import { guessLink, packRings, readGuess, unpackRings } from "./pack";

const body = averageBody("female", 168, 66);

test("a body survives being packed, to within a few millimetres", () => {
  const back = new Map(unpackRings(packRings(body)).map((r) => [`${r.part}:${r.row}`, r]));
  let far = 0;
  for (const r of body) {
    const b = back.get(`${r.part}:${r.row}`);
    if (b) far = Math.max(far, Math.abs(b.a - r.a), Math.abs(b.x - r.x), Math.abs(b.z - r.z), Math.abs(b.b - r.b));
  }
  // in shares of body height: 2 cm at the very worst slice
  expect(far).toBeLessThan(0.0125);
  expect(back.size).toBeGreaterThan(body.length * 0.97);
});

test("a guess link carries the body and the number, and hides both after the #", () => {
  for (const fat of [4.2, 18.3, 31, 54.9]) {
    const url = new URL(guessLink("https://example.com", body, fat));
    expect(url.pathname + url.search).toBe("/guess");
    expect(url.href.length).toBeLessThan(1500);
    const g = readGuess(url.hash)!;
    expect(g.fat).toBeCloseTo(fat, 1);
    expect(g.rings.length).toBeGreaterThan(body.length * 0.97);
  }
});

test("broken links are ignored", () => {
  const good = new URL(guessLink("https://example.com", body, 20)).hash;
  for (const bad of ["", "#", "#AAAA", "#%%%", "#how", "#accuracy", good.slice(0, 60), good.slice(0, 400), `#${"A".repeat(600)}`]) expect(readGuess(bad)).toBeNull();
});
