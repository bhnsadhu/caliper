import { girth, measuredRings } from "../body/trace";
import type { Girths } from "../body/trace";
import type { Ring } from "../body/rings";
import type { Tag } from "../body/scene";
import { showGirth, type Units } from "../lib/units";

const WORDS: Partial<Record<keyof Girths, string>> = { chest: "chest", waist: "waist", hip: "hips", thigh: "thigh" };
const SIDE: Partial<Record<keyof Girths, 1 | -1>> = { chest: -1, waist: 1, hip: 1, thigh: -1 };

/** Pointers from the measured slices to their girths. Without measured girths, the drawn ones are used. */
export function tagsFor(rings: Ring[], h: number, units: Units, pick: (keyof Girths)[], known?: Partial<Girths>): Tag[] {
  const at = measuredRings(rings);
  return pick.flatMap((name) => {
    const r = at.get(name);
    if (!r) return [];
    return [{ row: r[0].row, title: WORDS[name]!, value: showGirth(known?.[name] ?? girth(r[0].a, r[0].b) * h, units), side: SIDE[name]!, rings: r }];
  });
}
