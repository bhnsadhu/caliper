import { ROWS, type Part, type Ring } from "../body/rings";

/** Every other slice, one byte per length: a whole body in about 600 characters, short enough for a link. */
const PARTS: Part[] = ["torso", "armL", "armR", "legL", "legR"];
const STEP = 2;
const UNIT = 0.0022;
const byte = (v: number, zero: number) => Math.min(255, Math.max(0, Math.round(v / UNIT) + zero));

export function packRings(rings: Ring[]): Uint8Array {
  const out: number[] = [];
  for (let row = 0; row < ROWS; row += STEP) {
    const here = PARTS.map((p) => rings.find((r) => r.row === row && r.part === p));
    out.push(here.reduce((m, r, i) => m | (r ? 1 << i : 0), 0));
    for (const r of here) if (r) out.push(byte(r.x, 128), byte(r.a, 0), byte(r.z, 128), byte(r.b, 0));
  }
  return Uint8Array.from(out);
}

export function unpackRings(d: Uint8Array): Ring[] {
  const out: Ring[] = [];
  let at = 0;
  for (let row = 0; row < ROWS && at < d.length; row += STEP) {
    const mask = d[at++];
    PARTS.forEach((part, i) => {
      if (!(mask & (1 << i))) return;
      const [x, a, z, b] = d.subarray(at, at + 4);
      at += 4;
      out.push({ row, part, x: (x - 128) * UNIT, a: a * UNIT, z: (z - 128) * UNIT, b: b * UNIT });
    });
  }
  // The slices in between are halfway between their neighbours, unless an arm or a leg starts there:
  // the torso narrows at once at that point, so the slice above is the better guess.
  const at2 = new Map(out.map((r) => [`${r.part}:${r.row}`, r]));
  const parts = (row: number) => PARTS.filter((p) => at2.has(`${p}:${row}`)).join();
  for (const r of [...out]) {
    const row = r.row + 1;
    const n = at2.get(`${r.part}:${r.row + STEP}`);
    if (row >= ROWS) continue;
    if (n && parts(r.row) === parts(r.row + STEP)) out.push({ row, part: r.part, x: (r.x + n.x) / 2, a: (r.a + n.a) / 2, z: (r.z + n.z) / 2, b: (r.b + n.b) / 2 });
    else if (n || row === ROWS - 1) out.push({ ...r, row });
  }
  return out;
}

export function toText(d: Uint8Array): string {
  let s = "";
  for (const b of d) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromText(s: string): Uint8Array {
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}

/**
 * "Guess mine" links. Everything after the # stays in the browser, so the body and the number never
 * reach a server. The number is scrambled only so that nobody reads it off the address by accident.
 */
export function guessLink(origin: string, rings: Ring[], fat: number): string {
  const body = packRings(rings);
  const n = Math.round(fat * 10);
  const key = body.reduce((s, b) => (s * 31 + b) & 0xffff, 7);
  const all = new Uint8Array(body.length + 3);
  all.set([1, ((n ^ key) >> 8) & 255, (n ^ key) & 255]);
  all.set(body, 3);
  return `${origin}/#guess=${toText(all)}`;
}
export function readGuess(hash: string): { rings: Ring[]; fat: number } | null {
  const s = /^#guess=([\w-]+)$/.exec(hash)?.[1];
  if (!s) return null;
  try {
    const all = fromText(s);
    if (all[0] !== 1) return null;
    const body = all.subarray(3);
    const key = body.reduce((k, b) => (k * 31 + b) & 0xffff, 7);
    const fat = (((all[1] << 8) | all[2]) ^ key) / 10;
    const rings = unpackRings(body);
    return rings.length > 60 && fat >= 2 && fat <= 70 ? { rings, fat } : null;
  } catch {
    return null;
  }
}
