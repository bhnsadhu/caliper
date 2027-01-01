import { drawBody, project, type Look, type View } from "./draw";
import { ROWS, type Ring } from "./rings";

export const BLUE = "#0a2a9e";
export const LOOK: Look = { line: "#e9eef5", skin: "#0c2fae", mark: "#ff6a3d", width: 1.1 };
const WHITE = "#ffffff";

export interface Tag {
  /** slice the tag points at */
  row: number;
  title: string;
  value: string;
  side: -1 | 1;
  /** rings to paint in the marking colour */
  rings: Ring[];
}
export interface Cut {
  /** the photo (or outline) being read, drawn so the person lands exactly on the rings */
  image: CanvasImageSource;
  /** in image pixels: top of the head, height of the person, middle of the upper body */
  top: number;
  tall: number;
  centre: number;
  width: number;
  height: number;
  flip: boolean;
}
export interface Shot {
  rings: Ring[];
  /** body height as a share of the tallest the stage can hold */
  size: number;
  tags: Tag[];
  /** jaws holding the body from head to floor: what to write along the beam, and how many marks to cut into it */
  jaws: { text: string; marks: number } | null;
  /** share of the stage's height to leave free at the top, for words */
  head?: number;
  /** pixels to leave free under the floor */
  foot?: number;
  lit: number | null;
  cut: Cut | null;
}
const key = (r: Ring) => `${r.part}:${r.row}`;
const ease = (from: number, to: number, dt: number, ms: number) => to + (from - to) * Math.exp(-dt / ms);
const quiet = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Owns the canvas. Everything it shows eases towards the latest shot, so callers only say what, not how. */
export class Scene {
  private cur = new Map<string, Ring>();
  private shot: Shot = { rings: [], size: 1, tags: [], jaws: null, lit: null, cut: null };
  private yaw = 0.5;
  private spin = 0;
  private held = false;
  private idle = 0;
  private sway = Math.PI / 2;
  private pitch = 0.24;
  private size = 1;
  private jaw = 0;
  private grip = { text: "", marks: 0 };
  private head = 0.06;
  private foot = 0;
  /** how far the figure steps aside for the beam on a narrow stage, as a share of its width */
  private aside = 0;
  private tagIn = 0;
  private last = 0;
  private raf = 0;
  private w = 0;
  private h = 0;
  /** while a photo is being read: how far down the cut has got, 0 to 1, or null */
  private cutAt: number | null = null;
  private cutStart = 0;
  private cutDone: (() => void) | null = null;
  private onRow: ((row: number) => void) | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.raf = requestAnimationFrame(this.tick);
  }
  destroy(): void {
    cancelAnimationFrame(this.raf);
  }
  /** Stops drawing while nobody can see the stage. */
  rest(on: boolean): void {
    cancelAnimationFrame(this.raf);
    this.last = 0;
    if (!on) this.raf = requestAnimationFrame(this.tick);
  }
  resize(w: number, h: number): void {
    const d = Math.min(devicePixelRatio || 1, 2.5);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * d);
    this.canvas.height = Math.round(h * d);
    this.paint();
  }
  show(s: Shot): void {
    if (s.tags.length && !this.shot.tags.length) this.tagIn = 0;
    this.shot = s;
    if (s.jaws) this.grip = s.jaws;
    if (!this.cur.size) {
      for (const r of s.rings) this.cur.set(key(r), { ...r });
      this.head = s.head ?? 0.06;
      this.foot = s.foot ?? 0;
      this.aside = s.jaws ? 1 : 0;
      this.size = s.size;
    }
  }
  /** Slices the photo from head to floor into rings. Resolves when the last slice is done. */
  read(ms: number, onRow: (row: number) => void): Promise<void> {
    this.cur = new Map(this.shot.rings.map((r) => [key(r), { ...r }]));
    this.cutAt = 0;
    this.cutStart = 0;
    this.onRow = onRow;
    this.yaw = 0;
    this.pitch = 0;
    this.spin = 0;
    this.size = 1;
    this.cutMs = quiet() ? 1 : ms;
    return new Promise((done) => (this.cutDone = done));
  }
  private cutMs = 2200;

  hold(): void {
    this.held = true;
    this.spin = 0;
  }
  turn(dx: number, dt: number): void {
    this.yaw += dx * 0.011;
    this.spin = (dx * 0.011) / Math.max(dt, 8);
  }
  release(): void {
    this.held = false;
    this.idle = 0;
  }
  nudge(by: number): void {
    this.yaw += by;
    this.idle = 0;
  }

  view(): View {
    const top = this.h * this.head;
    const free = this.h - Math.max(this.h * 0.055, 26, this.foot) - top;
    const room = Math.min(free, this.w * 1.5);
    const scale = room * this.size;
    const floor = top + (free + room) / 2;
    return { cx: this.w * (0.5 + (this.w < 600 ? 0.06 * this.aside : 0)), top: floor - scale * Math.cos(this.pitch), scale, yaw: this.yaw, pitch: this.pitch };
  }

  private tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(64, now - (this.last || now));
    this.last = now;
    if (!this.w) return;
    this.step(now, dt);
    this.paint();
  };

  private step(now: number, dt: number): void {
    const s = this.shot;
    const snap = quiet();
    if (this.cutAt !== null) {
      if (!this.cutStart) this.cutStart = now;
      const before = Math.floor(this.cutAt * ROWS);
      const t = Math.min(1, (now - this.cutStart) / this.cutMs);
      // slow over the torso, where the tapes go, quick over head and legs
      this.cutAt = t < 0.5 ? 1.16 * t : 0.58 + (t - 0.5) * 0.84;
      for (let r = before; r < Math.floor(this.cutAt * ROWS); r++) this.onRow?.(r);
      if (t >= 1) {
        this.cutAt = null;
        this.sway = 0;
        this.idle = 9e9;
        this.cutDone?.();
        this.cutDone = null;
      }
      return;
    }
    // rings
    const want = new Map(s.rings.map((r) => [key(r), r]));
    const f = (a: number, b: number) => (snap ? b : ease(a, b, dt, 110));
    for (const [k, r] of want) {
      const c = this.cur.get(k) ?? { ...r, a: 0, b: 0 };
      this.cur.set(k, { ...r, x: f(c.x, r.x), a: f(c.a, r.a), z: f(c.z, r.z), b: f(c.b, r.b) });
    }
    for (const [k, c] of this.cur)
      if (!want.has(k)) {
        const a = f(c.a, 0);
        if (a < 0.002) this.cur.delete(k);
        else this.cur.set(k, { ...c, a, b: f(c.b, 0) });
      }
    this.size = f(this.size, s.size);
    this.head = f(this.head, s.head ?? 0.06);
    this.foot = f(this.foot, s.foot ?? 0);
    this.aside = f(this.aside, s.jaws ? 1 : 0);
    this.pitch = snap ? 0.24 : ease(this.pitch, 0.24, dt, 420);
    this.jaw = f(this.jaw, s.jaws ? 1 : 0);
    this.tagIn = snap ? 1 : Math.min(1, this.tagIn + dt / 900);
    // turning: inertia first, then an easy sway once nobody is touching it
    if (!this.held) {
      this.yaw += this.spin * dt;
      this.spin *= Math.exp(-dt / 380);
      this.idle += dt;
      if (this.idle > 1600 && !snap) {
        this.sway += dt * 0.00042;
        const turns = Math.round(this.yaw / (2 * Math.PI)) * 2 * Math.PI;
        this.yaw = ease(this.yaw, turns + Math.sin(this.sway) * 0.72, dt, 900);
      }
    }
  }

  private paint(): void {
    const c = this.canvas.getContext("2d")!;
    const d = this.canvas.width / this.w;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.fillStyle = BLUE;
    c.fillRect(0, 0, this.w, this.h);
    const v = this.view();
    const rings = [...this.cur.values()];
    if (this.cutAt !== null) return this.paintCut(c, v, rings);
    const marks = new Map<Ring, number>();
    const k = this.tagIn;
    this.shot.tags.forEach((t, i) => {
      const on = Math.min(1, Math.max(0, k * 2.4 - i * 0.3));
      if (on <= 0) return;
      const dim = this.shot.lit !== null && this.shot.lit !== i;
      for (const q of t.rings) {
        const r = this.cur.get(key(q));
        if (r && !dim) marks.set(r, this.shot.lit === i ? 1.6 : 1);
      }
    });
    drawBody(c, rings, v, LOOK, marks);
    if (this.jaw > 0.01) this.paintJaws(c, v);
    this.paintTags(c, v, k);
  }

  /** The reading: photo below the cut, finished slices above it. */
  private paintCut(c: CanvasRenderingContext2D, v: View, rings: Ring[]): void {
    const cut = this.shot.cut;
    const y = v.top + this.cutAt! * v.scale;
    if (cut) {
      const s = v.scale / cut.tall;
      c.save();
      c.beginPath();
      c.rect(0, y, this.w, this.h - y);
      c.clip();
      c.translate(v.cx, v.top);
      c.scale(cut.flip ? -s : s, s);
      c.drawImage(cut.image, -cut.centre, -cut.top, cut.width, cut.height);
      c.restore();
    }
    const done = rings.filter((r) => (r.row + 0.5) / ROWS < this.cutAt!);
    drawBody(c, done, v, { ...LOOK, width: 1.4 });
    c.fillStyle = LOOK.mark;
    c.fillRect(0, y - 1, this.w, 2);
  }

  /** A caliper held against the body: lower jaw on the floor, upper jaw on the head, a mark every 10 cm. */
  private paintJaws(c: CanvasRenderingContext2D, v: View): void {
    const wide = Math.max(9, Math.min(15, v.scale * 0.02));
    const beam = Math.max(38, v.cx - v.scale * 0.34);
    const head = v.top - 3;
    const floor = v.top + v.scale * Math.cos(v.pitch) + 5;
    const lip = wide * 1.5;
    c.globalAlpha = this.jaw;
    c.fillStyle = LOOK.mark;
    c.fillRect(beam - wide, head - lip, wide, floor - head + 2 * lip);
    const tip = v.cx - v.scale * 0.03;
    for (const [y, up] of [[head, -1], [floor, 1]] as const) {
      c.beginPath();
      c.moveTo(beam - 1, y);
      c.lineTo(tip, y);
      c.lineTo(beam + wide, y + up * lip);
      c.lineTo(beam - 1, y + up * lip);
      c.fill();
    }
    c.fillStyle = BLUE;
    const gap = (floor - head) / Math.max(1, this.grip.marks);
    for (let i = 1; i < this.grip.marks; i++) c.fillRect(beam - wide * (i % 5 ? 0.45 : 0.8), floor - i * gap - 1, wide, 2);
    c.fillStyle = WHITE;
    c.font = `600 ${v.scale > 520 ? 17 : 14}px Archivo, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.save();
    c.translate(beam - wide - 10, (head + floor) / 2);
    c.rotate(-Math.PI / 2);
    c.fillText(this.grip.text, 0, 0);
    c.restore();
    c.globalAlpha = 1;
  }

  /** How far the arms reach from the middle of the body between two slices, seen from the front. */
  private arms(from: number, to: number): number {
    let far = 0;
    for (const r of this.shot.rings) if ((r.part === "armL" || r.part === "armR") && r.row > from && r.row < to) far = Math.max(far, Math.abs(r.x) + r.a);
    return far;
  }

  private paintTags(c: CanvasRenderingContext2D, v: View, k: number): void {
    const big = v.scale > 520 ? 18 : 15;
    const tall = (big * 1.8 * ROWS) / v.scale;
    const taken: { side: number; y: number }[] = [];
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    this.shot.tags.forEach((t, i) => {
      const on = Math.min(1, Math.max(0, k * 2.4 - i * 0.3 - 0.35));
      if (on <= 0) return;
      const r = this.cur.get(key(t.rings[t.rings.length > 1 && t.side > 0 ? 1 : 0]));
      if (!r) return;
      // the widest point of the ring on this side, wherever the body is turned
      const reach = Math.hypot(r.a * Math.cos(v.yaw), r.b * Math.sin(v.yaw));
      const [mx, my] = project(v, r.x, (r.row + 0.5) / ROWS, r.z);
      c.font = `400 ${big}px Archivo, sans-serif`;
      const name = c.measureText(`${t.title} `).width;
      c.font = `600 ${big}px Archivo, sans-serif`;
      const all = name + c.measureText(t.value).width;
      // words sit on their line, or hang under it when the tag above is too close
      const under = taken.some((q) => q.side === t.side && my > q.y && my - q.y < big * 1.8);
      taken.push({ side: t.side, y: my });
      const base = under ? my + big + 4 : my - 8;
      // clear of the arms where there is room, over them where there isn't, never off the stage
      const clear = this.arms(t.row - (under ? 3 : tall), t.row + (under ? tall : 3)) * v.scale + 14;
      const edge = Math.min((t.side > 0 ? this.w - v.cx : v.cx) - 14, Math.max(v.scale * 0.21, clear) + all);
      const x0 = mx + t.side * (reach * v.scale + 5);
      const x1 = v.cx + t.side * edge;
      const from = t.side > 0 ? x1 - all : x1;
      const dim = this.shot.lit !== null && this.shot.lit !== i;
      c.globalAlpha = on;
      if (edge < clear + all) {
        c.fillStyle = BLUE;
        c.fillRect(from - 7, base - big - 1, all + 14, big + 7);
      }
      c.globalAlpha = on * (dim ? 0.45 : 1);
      c.fillStyle = LOOK.mark;
      c.fillRect(Math.min(x0, x0 + (x1 - x0) * on), my - 1, Math.abs(x1 - x0) * on, 2);
      c.fillStyle = WHITE;
      c.fillText(t.value, from + name, base);
      c.font = `400 ${big}px Archivo, sans-serif`;
      c.fillText(t.title, from, base);
      c.globalAlpha = 1;
    });
  }
}
