import { sizeTerms } from "../body/rings";
import type { Person } from "./fat";
import report from "./report.json";

/**
 * Body fat, waist and hips of the average American of this sex, age and size, from the CDC's tapes and
 * scans. It says nothing about any one person, so it is only used for the figures that stand for nobody.
 */
export function typical({ sex, age, h, w }: Person): { fat: number; waist: number; hip: number } {
  const size = sizeTerms(h, w);
  const x = [...size, age / 50, (age / 50) ** 2, 1 / size[4]];
  const at = (c: number[]) => c.reduce((s, v, i) => s + v * x[i], 0);
  const { fat, waist, hip } = report.typical.fits[sex];
  return { fat: at(fat), waist: at(waist), hip: at(hip) };
}
