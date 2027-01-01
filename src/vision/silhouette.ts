/**
 * Lines every outline up the same way the training data was lined up: cropped to the person, head to
 * feet filling rows 4 to 252 of 256, centred on the upper body. Height is then always 248 units.
 */
export const ROWS_IN = 256;
export const PAD = 4;
export const COLS_IN = 224;
const SPAN = ROWS_IN - 2 * PAD;

/** 1 where the person is, row by row. */
export interface Mask {
  w: number;
  h: number;
  on: Uint8Array;
}
export interface Frame {
  /** first and one-past-last row with the person in it, in mask pixels */
  top: number;
  bottom: number;
  /** middle of the upper body, in mask pixels */
  centre: number;
  /** aligned units per mask pixel */
  scale: number;
  /** the outline touches the top or bottom edge of the picture */
  cutTop: boolean;
  cutBottom: boolean;
}
export interface Aligned {
  w: number;
  /** ROWS_IN rows of w coverage values from 0 to 1 */
  px: Float32Array;
  frame: Frame;
}

export function findFrame(m: Mask): Frame | null {
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < m.h; y++) {
    let n = 0;
    for (let x = 0, i = y * m.w; x < m.w; x++, i++) n += m.on[i];
    if (n >= 3) {
      if (top < 0) top = y;
      bottom = y + 1;
    }
  }
  const tall = bottom - top;
  if (top < 0 || tall < 50) return null;
  let sum = 0;
  let mass = 0;
  for (let y = top + Math.floor(0.15 * tall); y < top + Math.floor(0.5 * tall); y++)
    for (let x = 0, i = y * m.w; x < m.w; x++, i++)
      if (m.on[i]) {
        sum += x;
        mass++;
      }
  return {
    top,
    bottom,
    centre: sum / Math.max(mass, 1) + 0.5,
    scale: SPAN / tall,
    cutTop: top <= 1,
    cutBottom: bottom >= m.h - 1,
  };
}

/** Which input pixels fall inside each output pixel (their centres do). */
function bins(count: number, start: number, step: number, limit: number): [Int32Array, Int32Array, Int32Array] {
  const from = new Int32Array(count);
  const to = new Int32Array(count);
  const size = new Int32Array(count);
  for (let o = 0; o < count; o++) {
    const mid = start + (o + 0.5) * step;
    const half = Math.max(step, 1) / 2;
    const a = Math.ceil(mid - half - 0.5 + 1e-9);
    const b = Math.floor(mid + half - 0.5 + 1e-9) + 1;
    size[o] = Math.max(1, b - a);
    from[o] = Math.min(limit, Math.max(0, a));
    to[o] = Math.min(limit, Math.max(0, b));
  }
  return [from, to, size];
}

export function align(m: Mask, width = COLS_IN): Aligned | null {
  const f = findFrame(m);
  if (!f) return null;
  const step = 1 / f.scale;
  const [x0, x1, nx] = bins(width, f.centre - (width / 2) * step, step, m.w);
  const [y0, y1, ny] = bins(ROWS_IN, f.top - PAD * step, step, m.h);
  const px = new Float32Array(ROWS_IN * width);
  const row = new Float32Array(width);
  for (let oy = 0; oy < ROWS_IN; oy++) {
    row.fill(0);
    for (let y = y0[oy]; y < y1[oy]; y++) {
      const base = y * m.w;
      for (let ox = 0; ox < width; ox++) {
        let n = 0;
        for (let x = x0[ox]; x < x1[ox]; x++) n += m.on[base + x];
        row[ox] += n / nx[ox];
      }
    }
    for (let ox = 0; ox < width; ox++) px[oy * width + ox] = row[ox] / ny[oy];
  }
  return { w: width, px, frame: f };
}

export function mirror(a: Aligned): Aligned {
  const px = new Float32Array(a.px.length);
  for (let y = 0; y < ROWS_IN; y++) for (let x = 0; x < a.w; x++) px[y * a.w + x] = a.px[y * a.w + a.w - 1 - x];
  return { ...a, px };
}

/** Keeps the largest connected shape: other people, reflections and specks go. */
export function largest(m: Mask): Mask {
  const { w, h, on } = m;
  const id = new Int32Array(w * h);
  const queue = new Int32Array(w * h);
  let best = 0;
  let bestN = 0;
  let n = 0;
  for (let s = 0; s < on.length; s++) {
    if (!on[s] || id[s]) continue;
    id[s] = ++n;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    while (head < tail) {
      const i = queue[head++];
      const x = i % w;
      if (x > 0 && on[i - 1] && !id[i - 1]) (id[i - 1] = n), (queue[tail++] = i - 1);
      if (x < w - 1 && on[i + 1] && !id[i + 1]) (id[i + 1] = n), (queue[tail++] = i + 1);
      if (i >= w && on[i - w] && !id[i - w]) (id[i - w] = n), (queue[tail++] = i - w);
      if (i < w * (h - 1) && on[i + w] && !id[i + w]) (id[i + w] = n), (queue[tail++] = i + w);
    }
    if (tail > bestN) (bestN = tail), (best = n);
  }
  return { w, h, on: id.map((v) => (v === best && best ? 1 : 0)) as unknown as Uint8Array };
}
