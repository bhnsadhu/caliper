import type { Sex } from "../body/rings";
import type { Group } from "../model/fat";
import { defaultUnits, type Units } from "./units";

/** Everything Caliper remembers lives in this browser's storage and nowhere else. Photos are never kept. */
export interface Profile {
  sex: Sex | null;
  age: number;
  h: number;
  w: number;
  units: Units;
  group?: Group;
  /** a real scan minus Caliper's estimate on the same day */
  shift?: number;
}
export interface Saved {
  /** when, in ms */
  t: number;
  fat: number;
  low: number;
  high: number;
  waist: number;
  w: number;
  /** packed rings */
  body: string;
}
const PROFILE = "caliper.profile";
const SAVED = "caliper.readings";

function load<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}
function keep(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // private windows may refuse: the reading still works, it just isn't remembered
  }
}
export const loadProfile = (): Profile => ({ sex: null, age: 30, h: 172, w: 74, units: defaultUnits(), ...load<Partial<Profile>>(PROFILE, {}) });
export const keepProfile = (p: Profile) => keep(PROFILE, p);
export const loadSaved = () => load<Saved[]>(SAVED, []);
export const keepSaved = (s: Saved[]) => keep(SAVED, s);
