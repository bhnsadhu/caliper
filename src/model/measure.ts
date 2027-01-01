import { conv, dense, type Conv, type Dense, type Volume } from "./net";
import { mirror, ROWS_IN, type Aligned } from "../vision/silhouette";
import type { Girths } from "../body/trace";
import type { Sex } from "../body/rings";

interface Head {
  tensors: { name: string; shape: number[]; at: number }[];
  targets: string[];
  /** spread of each target around what size alone predicts, cm */
  sd: number[];
  /** girths from height and weight alone: 6 terms per target, by sex */
  base: Record<Sex, number[][]>;
}
interface Member {
  convs: Conv[];
  shape: Dense;
  size: Dense;
  mix: Dense;
  last: Dense;
}
export interface MeasureModel {
  members: Member[];
  head: Head;
}

function half(u: number): number {
  const s = u & 0x8000 ? -1 : 1;
  const e = (u >> 10) & 31;
  const f = u & 1023;
  if (e === 0) return s * f * 2 ** -24;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

/** File layout: 4-byte header length, JSON header, then half-precision weights. */
export function readMeasureModel(buf: ArrayBuffer): MeasureModel {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head;
  const raw = new Uint16Array(buf.slice(4 + n));
  const t = new Map<string, { shape: number[]; d: Float32Array }>();
  for (const { name, shape, at } of head.tensors) {
    const d = new Float32Array(shape.reduce((a, b) => a * b, 1));
    for (let i = 0; i < d.length; i++) d[i] = half(raw[at + i]);
    t.set(name, { shape, d });
  }
  const members: Member[] = [];
  for (let m = 0; t.has(`${m}.mix.w`); m++) {
    const linear = (name: string): Dense => {
      const w = t.get(`${m}.${name}.w`)!;
      return { kind: "dense", out: w.shape[0], in: w.shape[1], w: w.d, b: t.get(`${m}.${name}.b`)!.d };
    };
    const convs = Array.from({ length: 6 }, (_, i): Conv => {
      const w = t.get(`${m}.conv${i}.w`)!;
      return { kind: "conv", out: w.shape[0], in: w.shape[1], k: w.shape[2], stride: i < 5 ? 2 : 1, w: w.d, b: t.get(`${m}.conv${i}.b`)!.d };
    });
    members.push({ convs, shape: linear("shape"), size: linear("size"), mix: linear("mix"), last: linear("last") });
  }
  return { members, head };
}

/** Everything the outline network knows a body by, in cm. */
export type AllGirths = Girths & Record<string, number>;

/** What height, weight and sex alone say about every girth. */
export function girthsFromSize(head: Head, sex: Sex, h: number, w: number): AllGirths {
  const x = [1, h / 170, w / 75, w / (h / 100) ** 2 / 25, (w / 75) ** 2, (h / 170) * (w / 75)];
  return Object.fromEntries(head.targets.map((n, i) => [n, head.base[sex].reduce((s, row, k) => s + row[i] * x[k], 0)])) as AllGirths;
}

/** Girths from an aligned outline: the mean of every member, each shown the outline and its mirror image. */
export function measure(m: MeasureModel, outline: Aligned, sex: Sex, h: number, w: number): AllGirths {
  const body = [(h - 170) / 10, (w - 75) / 18, (w / (h / 100) ** 2 - 25.5) / 5, sex === "male" ? 1 : -1];
  const sum = new Float64Array(m.head.targets.length);
  const views = [outline, mirror(outline)];
  for (const net of m.members) {
    const size = dense(body, net.size, true);
    for (const view of views) {
      let v: Volume = { c: 1, h: ROWS_IN, w: view.w, d: view.px };
      for (const c of net.convs) v = conv(v, c);
      const both = [...dense(v.d, net.shape, true), ...size];
      dense(dense(both, net.mix, true), net.last, false).forEach((y, i) => (sum[i] += y));
    }
  }
  const base = girthsFromSize(m.head, sex, h, w);
  const runs = m.members.length * views.length;
  return Object.fromEntries(m.head.targets.map((n, i) => [n, base[n] + (sum[i] / runs) * m.head.sd[i]])) as AllGirths;
}
