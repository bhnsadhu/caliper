import { ROWS, type Ring } from "./rings";

export interface Look {
  line: string;
  /** what the rings are filled with, so near ones hide far ones */
  skin: string;
  mark: string;
  width: number;
}
export interface View {
  /** screen position of the middle of the feet-to-head axis */
  cx: number;
  top: number;
  /** pixels per body height */
  scale: number;
  yaw: number;
  pitch: number;
}
const STEPS = 40;
const COS = Array.from({ length: STEPS }, (_, i) => Math.cos((i / STEPS) * 2 * Math.PI));
const SIN = Array.from({ length: STEPS }, (_, i) => Math.sin((i / STEPS) * 2 * Math.PI));

/** Screen position of a point on the body. x right, y down from the head, z towards you, all in heights. */
export function project(v: View, x: number, y: number, z: number): [number, number, number] {
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const sx = x * c + z * s;
  const near = -x * s + z * c;
  return [v.cx + sx * v.scale, v.top + (y * Math.cos(v.pitch) + near * Math.sin(v.pitch)) * v.scale, near];
}

/** Paints from the floor up, so each slice sits on the one below it. `marked` rows are the measured ones. */
export function drawBody(ctx: CanvasRenderingContext2D, rings: Ring[], v: View, look: Look, marked?: Map<Ring, number>): void {
  const order = rings
    .map((r) => ({ r, near: -r.x * Math.sin(v.yaw) + r.z * Math.cos(v.yaw) }))
    .sort((p, q) => q.r.row - p.r.row || p.near - q.near);
  ctx.lineJoin = "round";
  for (const { r } of order) {
    const y = (r.row + 0.5) / ROWS;
    ctx.beginPath();
    for (let i = 0; i < STEPS; i++) {
      const [px, py] = project(v, r.x + COS[i] * r.a, y, r.z + SIN[i] * r.b);
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    const on = marked?.get(r) ?? 0;
    ctx.fillStyle = look.skin;
    ctx.fill();
    ctx.lineWidth = look.width * (1 + on * 1.6);
    ctx.strokeStyle = on > 0 ? look.mark : look.line;
    ctx.stroke();
  }
}
