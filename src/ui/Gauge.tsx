import { useEffect, useRef, useState } from "react";
import report from "../model/report.json";

/** The jaws stop at 5 points: past that, nearly everyone is inside them. */
const MOST = 5;
/** One centimetre on the beam, as a share of the picture's width. */
const CM = 141.87 / 2378;
const AVERAGE = Math.round(report.photo.all.miss * 10) / 10;
const WAYS = [
  ["Caliper, from a photo", report.reach.photo],
  ["Caliper, photo and your tape", report.reach.both],
  ["Caliper, without the photo", report.reach.size],
  ["Height and waist formula (RFM)", report.reach.rfm],
  ["BMI formula", report.reach.bmi],
] as const;

/** Percent of people within `open` points, read off a list with one entry per tenth of a point. */
function share(list: readonly number[], open: number): number {
  const at = open * 10;
  const i = Math.min(list.length - 2, Math.floor(at));
  return list[i] + (list[i + 1] - list[i]) * (at - i);
}

/** A real vernier caliper as a control: open it to the miss you would accept, and see who lands inside. */
export function Gauge() {
  const el = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(0);
  const touched = useRef(false);
  const grip = useRef<{ x: number; from: number } | null>(null);

  // the jaws open to the average miss when they first come on screen, which also shows that they slide
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setOpen(AVERAGE);
      return;
    }
    let frame = 0;
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        seen.disconnect();
        const start = performance.now() + 200;
        const step = (now: number) => {
          if (touched.current) return;
          const u = Math.min(1, Math.max(0, (now - start) / 1600));
          setOpen(AVERAGE * (1 - (1 - u) ** 4));
          if (u < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      },
      { rootMargin: "0px 0px -35% 0px" },
    );
    seen.observe(el.current!);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  const set = (v: number) => {
    touched.current = true;
    setOpen(Math.min(MOST, Math.max(0, v)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const now = Math.round(open * 10) / 10;
    const keys: Record<string, number> = { ArrowRight: now + 0.1, ArrowUp: now + 0.1, ArrowLeft: now - 0.1, ArrowDown: now - 0.1, PageUp: now + 1, PageDown: now - 1, Home: 0, End: MOST };
    const to = keys[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  };
  const points = open.toFixed(1);
  return (
    <div className="measure">
      <div className="measure-head">
        <h2>How close it gets</h2>
        <p className="lead">
          Slide the jaws. This is how many people land within <b>{`${points}\u00a0points`}</b> of a hospital DXA scanner.
        </p>
      </div>
      <div
        ref={el}
        className="gauge"
        style={{ "--open": open } as React.CSSProperties}
        role="slider"
        tabIndex={0}
        aria-label="The miss you would accept, in points"
        aria-valuemin={0}
        aria-valuemax={MOST}
        aria-valuenow={+points}
        aria-valuetext={`Within ${points} points: ${WAYS.map(([name, list]) => `${name}, ${Math.round(share(list, open))}%`).join("; ")}`}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          grip.current = { x: e.clientX, from: open };
          touched.current = true;
        }}
        onPointerMove={(e) => grip.current && set(grip.current.from + (e.clientX - grip.current.x) / (e.currentTarget.clientWidth * CM))}
        onPointerUp={() => (grip.current = null)}
        onPointerCancel={() => (grip.current = null)}
      >
        <img src="/art/caliper-beam.webp" srcSet="/art/caliper-beam-half.webp 1189w, /art/caliper-beam.webp 2378w" sizes="(max-width: 819px) 185vw, 94vw" width="2378" height="940" alt="" loading="lazy" draggable={false} />
        <img className="slide" src="/art/caliper-slide.webp" srcSet="/art/caliper-slide-half.webp 410w, /art/caliper-slide.webp 820w" sizes="(max-width: 819px) 64vw, 33vw" width="820" height="940" alt="" loading="lazy" draggable={false} />
        <b aria-hidden="true">{points}</b>
      </div>
      <ul className="misses">
        {WAYS.map(([name, list]) => {
          const p = share(list, open);
          return (
            <li key={name}>
              <span>{name}</span>
              <b>{Math.round(p)}%</b>
              <i style={{ transform: `scaleX(${p / 100})` }} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
