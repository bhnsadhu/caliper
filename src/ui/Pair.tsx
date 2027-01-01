import { useEffect, useRef } from "react";
import { drawBody } from "../body/draw";
import { LOOK } from "../body/scene";
import { measuredRings } from "../body/trace";
import type { Ring } from "../body/rings";

/**
 * The two men of one height and one weight, side by side. Only phones show this: there the stage has
 * scrolled away by the time the text gets to them. They turn as the page moves.
 */
export function Pair({ bodies, on }: { bodies: Ring[][]; on: number }) {
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = el.current!;
    const c = canvas.getContext("2d")!;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const [w, h, dense] = [canvas.clientWidth, canvas.clientHeight, Math.min(3, devicePixelRatio || 1)];
      if (!w) return;
      if (canvas.width !== Math.round(w * dense)) [canvas.width, canvas.height] = [Math.round(w * dense), Math.round(h * dense)];
      c.setTransform(dense, 0, 0, dense, 0, 0);
      c.clearRect(0, 0, w, h);
      const r = canvas.getBoundingClientRect();
      const along = Math.min(1, Math.max(0, 1 - r.bottom / (innerHeight + h)));
      const scale = h * 0.84;
      bodies.forEach((rings, i) => {
        const waist = new Map((measuredRings(rings).get("waist") ?? []).map((q) => [q, 1]));
        drawBody(c, rings, { cx: w * (i ? 0.73 : 0.27), top: h * 0.07, scale, yaw: 1.7 - along * 2.4, pitch: 0.2 }, { ...LOOK, width: 1, line: i === on ? LOOK.line : "rgba(255,255,255,.42)" }, waist);
      });
    };
    const soon = () => (frame ||= requestAnimationFrame(draw));
    const fit = new ResizeObserver(soon);
    fit.observe(canvas);
    addEventListener("scroll", soon, { passive: true });
    return () => {
      fit.disconnect();
      removeEventListener("scroll", soon);
      cancelAnimationFrame(frame);
    };
  }, [bodies, on]);
  return <canvas ref={el} className="pair" role="img" aria-label="The two men as stacked rings, side by side. The second one's belly comes much further forward." />;
}
