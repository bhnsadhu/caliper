export type Units = "metric" | "imperial";
const CM = 2.54;
const KG = 0.45359237;

export const LIMITS = { height: [140, 205], weight: [40, 160], age: [18, 85] } as const;
export const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/** The US, Liberia and Myanmar measure people in feet and pounds. Everyone else gets centimetres. */
export function defaultUnits(lang = typeof navigator === "undefined" ? "en-GB" : navigator.language): Units {
  return /-(US|LR|MM)$/i.test(lang) ? "imperial" : "metric";
}
const tidy = (v: number, d = 0) => String(Number(v.toFixed(d)));

/** A number and its unit stay on one line. */
const together = (...parts: (string | number)[]) => parts.join("\u00a0");

export function showHeight(cm: number, u: Units): string {
  if (u === "metric") return together(tidy(cm, 1), "cm");
  const total = Math.round((cm / CM) * 2) / 2;
  return together(Math.floor(total / 12), "ft", tidy(total % 12, 1), "in");
}
export const showWeight = (kg: number, u: Units) => (u === "metric" ? together(tidy(kg, 1), "kg") : together(tidy(kg / KG), "lb"));
export const showGirth = (cm: number, u: Units) => (u === "metric" ? together(cm.toFixed(1), "cm") : together((cm / CM).toFixed(1), "in"));
/** Ruler steps, in the reader's own units. */
export const inches = (cm: number) => cm / CM;
export const fromInches = (i: number) => i * CM;
export const pounds = (kg: number) => kg / KG;
export const fromPounds = (lb: number) => lb * KG;

const nums = (s: string) => (s.replace(",", ".").match(/\d+(\.\d+)?/g) ?? []).map(Number);

/** Reads heights the way people write them: 178, 1.78, 5'10, 5 ft 10 in, 70in. Returns cm, or null. */
export function readHeight(text: string, u: Units): number | null {
  const n = nums(text);
  if (!n.length) return null;
  const s = text.toLowerCase();
  if (/cm/.test(s)) return n[0];
  if (/\dm|\d m/.test(s)) return n[0] * 100;
  if (/['’′]|ft|feet|foot/.test(s) || (n.length === 2 && n[0] < 9)) return fromInches(n[0] * 12 + (n[1] ?? 0));
  if (/["”″]|in/.test(s)) return fromInches(n[0]);
  if (n[0] > 1 && n[0] < 2.3 && u === "metric") return n[0] * 100;
  if (n[0] >= 120) return n[0];
  if (u === "imperial") return n[0] < 9 ? fromInches(n[0] * 12) : fromInches(n[0]);
  return n[0];
}
export function readWeight(text: string, u: Units): number | null {
  const n = nums(text);
  if (!n.length) return null;
  if (/kg|kilo/i.test(text)) return n[0];
  if (/lb|pound/i.test(text)) return fromPounds(n[0]);
  if (/st/i.test(text)) return fromPounds(n[0] * 14 + (n[1] ?? 0));
  return u === "metric" ? n[0] : fromPounds(n[0]);
}
export function readGirth(text: string, u: Units): number | null {
  const n = nums(text);
  if (!n.length) return null;
  if (/cm/i.test(text)) return n[0];
  if (/["”″]|in/i.test(text)) return fromInches(n[0]);
  return u === "metric" ? n[0] : fromInches(n[0]);
}
