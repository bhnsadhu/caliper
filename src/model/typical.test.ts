import { expect, test } from "vitest";
import { LIMITS } from "../lib/units";
import type { Sex } from "../body/rings";
import report from "./report.json";
import { typical } from "./typical";

test.each(report.typical.seen)("the average $sex of $age, $h cm and $w kg matches the $n people scanned near that size", (p) => {
  const t = typical({ ...p, sex: p.sex as Sex });
  expect(Math.abs(t.fat - p.fat)).toBeLessThan(1);
  expect(Math.abs(t.waist - p.waist)).toBeLessThan(1.5);
});

test("stays believable wherever the rulers are left", () => {
  for (const sex of ["female", "male"] as const)
    for (const age of LIMITS.age)
      for (const h of LIMITS.height)
        for (const w of LIMITS.weight) {
          const t = typical({ sex, age, h, w });
          expect(t.waist).toBeGreaterThan(45);
          expect(t.waist).toBeLessThan(190);
          expect(t.hip).toBeGreaterThan(60);
          expect(t.hip).toBeLessThan(200);
        }
});
