import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from "react";
import { Scene, type Shot } from "../body/scene";

export interface StageHandle {
  /** slices the photo in the current shot into rings */
  read(ms: number, onRow: (row: number) => void): Promise<void>;
}
interface Props {
  ref: Ref<StageHandle>;
  shot: Shot;
  /** what the figure shows, for people who can't see it */
  label: string;
  children?: ReactNode;
}

/** The half of the page that never leaves: one figure that changes instead of being replaced. */
export function Stage({ ref, shot, label, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const drag = useRef<{ x: number; t: number } | null>(null);

  useEffect(() => {
    const el = canvas.current!;
    const s = new Scene(el);
    scene.current = s;
    const fit = () => s.resize(el.clientWidth, el.clientHeight);
    const size = new ResizeObserver(fit);
    size.observe(el);
    const seen = new IntersectionObserver(([e]) => s.rest(!e.isIntersecting));
    seen.observe(el);
    document.fonts?.ready.then(fit);
    return () => {
      size.disconnect();
      seen.disconnect();
      s.destroy();
    };
  }, []);
  useEffect(() => scene.current!.show(shot), [shot]);
  useImperativeHandle(ref, () => ({ read: (ms, onRow) => scene.current!.read(ms, onRow) }), []);

  return (
    <div className="stage">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${label} Turn it with the left and right arrow keys.`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          scene.current!.nudge(e.key === "ArrowLeft" ? -0.25 : 0.25);
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, t: e.timeStamp };
          scene.current!.hold();
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          scene.current!.turn(e.clientX - d.x, e.timeStamp - d.t);
          drag.current = { x: e.clientX, t: e.timeStamp };
        }}
        onPointerUp={() => {
          drag.current = null;
          scene.current!.release();
        }}
        onPointerCancel={() => {
          drag.current = null;
          scene.current!.release();
        }}
      />
      {children}
    </div>
  );
}
