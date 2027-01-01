/** Just enough of a neural network to run the measuring model: strided convolutions and dense layers. */
export interface Conv {
  kind: "conv";
  in: number;
  out: number;
  k: number;
  stride: number;
  w: Float32Array;
  b: Float32Array;
}
export interface Dense {
  kind: "dense";
  in: number;
  out: number;
  w: Float32Array;
  b: Float32Array;
}
export interface Volume {
  c: number;
  h: number;
  w: number;
  d: Float32Array;
}

/** Convolution with half-kernel zero padding, then ReLU. */
export function conv(x: Volume, l: Conv): Volume {
  const { k, stride, in: ci, out: co } = l;
  const pad = (k - 1) >> 1;
  const H = Math.floor((x.h + 2 * pad - k) / stride) + 1;
  const W = Math.floor((x.w + 2 * pad - k) / stride) + 1;
  // one padded copy, so the inner loops never have to check edges
  const pw = x.w + 2 * pad;
  const ph = x.h + 2 * pad;
  const p = new Float32Array(ci * pw * ph);
  for (let c = 0; c < ci; c++)
    for (let y = 0; y < x.h; y++)
      p.set(x.d.subarray((c * x.h + y) * x.w, (c * x.h + y + 1) * x.w), c * pw * ph + (y + pad) * pw + pad);
  const out = new Float32Array(co * H * W);
  const w = l.w;
  for (let o = 0; o < co; o++) {
    const oo = o * H * W;
    for (let c = 0; c < ci; c++) {
      const kb = (o * ci + c) * k * k;
      const cb = c * pw * ph;
      if (k === 3) {
        const a0 = w[kb], a1 = w[kb + 1], a2 = w[kb + 2], a3 = w[kb + 3], a4 = w[kb + 4];
        const a5 = w[kb + 5], a6 = w[kb + 6], a7 = w[kb + 7], a8 = w[kb + 8];
        for (let y = 0, t = oo; y < H; y++) {
          let i = cb + y * stride * pw;
          for (let xx = 0; xx < W; xx++, t++, i += stride) {
            const j = i + pw;
            const q = j + pw;
            out[t] += a0 * p[i] + a1 * p[i + 1] + a2 * p[i + 2] + a3 * p[j] + a4 * p[j + 1] + a5 * p[j + 2] + a6 * p[q] + a7 * p[q + 1] + a8 * p[q + 2];
          }
        }
      } else if (k === 1) {
        const a = w[kb];
        for (let t = oo, i = cb; t < oo + H * W; t++, i++) out[t] += a * p[i];
      } else {
        for (let y = 0, t = oo; y < H; y++)
          for (let xx = 0; xx < W; xx++, t++) {
            let s = 0;
            for (let ky = 0, kk = kb; ky < k; ky++) {
              const i = cb + (y * stride + ky) * pw + xx * stride;
              for (let kx = 0; kx < k; kx++, kk++) s += w[kk] * p[i + kx];
            }
            out[t] += s;
          }
      }
    }
    const b = l.b[o];
    for (let t = oo; t < oo + H * W; t++) {
      const v = out[t] + b;
      out[t] = v > 0 ? v : 0;
    }
  }
  return { c: co, h: H, w: W, d: out };
}

export function dense(x: ArrayLike<number>, l: Dense, relu: boolean): Float32Array {
  const out = new Float32Array(l.out);
  for (let o = 0; o < l.out; o++) {
    let s = l.b[o];
    for (let i = 0, j = o * l.in; i < l.in; i++, j++) s += l.w[j] * x[i];
    out[o] = relu && s < 0 ? 0 : s;
  }
  return out;
}
