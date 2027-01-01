import { measuredRings } from "../body/trace";
import type { Girths } from "../body/trace";
import type { Ring } from "../body/rings";
import type { Tag } from "../body/scene";
import { showGirth, type Units } from "../lib/units";

const WORDS: Partial<Record<keyof Girths, string>> = { chest: "chest", waist: "waist", hip: "hips", thigh: "thigh" };
const SIDE: Partial<Record<keyof Girths, 1 | -1>> = { chest: -1, waist: 1, hip: 1, thigh: -1 };

/**
 * Pointers from slices to their girths. The girths always come from somewhere better than the drawing:
 * an ellipse around the same width and depth is about 6% shorter than a tape around a real body.
 */
export function tagsFor(rings: Ring[], units: Units, pick: (keyof Girths)[], girths: Partial<Girths>): Tag[] {
  const at = measuredRings(rings);
  return pick.flatMap((name) => {
    const r = at.get(name);
    const g = girths[name];
    return r && g ? [{ row: r[0].row, title: WORDS[name]!, value: showGirth(g, units), side: SIDE[name]!, rings: r }] : [];
  });
}
