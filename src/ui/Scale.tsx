import { useEffect, useRef, useState } from "react";

interface Props {
  /** ends of the scale, percent */
  from: number;
  to: number;
  /** where the two jaws sit */
  low: number;
  high: number;
  /** pointer under the beam */
  at?: number;
  /** share of people at each whole percent, starting from 0 */
  shares?: number[];
  label: string;
  /** makes the jaws one handle the reader can slide */
  onMove?: (v: number) => void;
}
const BARS = 116;
const BEAM = 30;
const TALL = BARS + BEAM + 34;

/** The instrument: a beam marked in percent and two jaws that close on the answer. */
export function Scale({ from, to, low, high, at, shares, label, onMove }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [shut, setShut] = useState(Boolean(onMove));
  useEffect(() => {
    const size = new ResizeObserver(([e]) => setW(e.contentRect.width));
    size.observe(box.current!);
    const t = setTimeout(() => setShut(true), 120);
    return () => {
      size.disconnect();
      clearTimeout(t);
    };
  }, []);

  const x = (v: number) => ((v - from) / (to - from)) * w;
  const top = Math.max(...(shares ?? [1]));
  const marks = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const move = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    onMove?.(Math.round(Math.min(to, Math.max(from, from + ((clientX - r.left) / r.width) * (to - from))) * 2) / 2);
  };
  const handle = onMove
    ? {
        role: "slider",
        tabIndex: 0,
        "aria-valuemin": from,
        "aria-valuemax": to,
        "aria-valuenow": at,
        "aria-valuetext": `${at} percent`,
        onKeyDown: (e: React.KeyboardEvent) => {
          const by = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5, PageUp: 5, PageDown: -5 }[e.key];
          if (!by) return;
          e.preventDefault();
          onMove(Math.min(to, Math.max(from, (at ?? from) + by)));
        },
        onPointerDown: (e: React.PointerEvent) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e.clientX);
        },
        onPointerMove: (e: React.PointerEvent) => e.buttons && move(e.clientX),
      }
    : { role: "img" };

  return (
    <div className={onMove ? "scale live" : "scale"} ref={box} aria-label={label} {...handle}>
      {w > 0 && (
        <svg width={w} height={TALL} viewBox={`0 0 ${w} ${TALL}`} aria-hidden="true">
          {shares &&
            marks.slice(0, -1).map((v) => {
              const t = ((shares[v] ?? 0) / top) * (BARS - 18);
              const inside = v + 1 > low && v < high;
              return <rect key={v} x={x(v) + 1} width={Math.max(1, x(v + 1) - x(v) - 2)} y={BARS - t} height={t} className={inside ? "bar in" : "bar"} />;
            })}
          <rect x="0" y={BARS} width={w} height={BEAM} className="beam" />
          <path className="ticks" d={marks.map((v) => `M${x(v)} ${BARS}v${v % 10 === 0 ? BEAM : v % 5 === 0 ? 16 : 9}`).join("")} />
          {marks
            .filter((v) => v % 10 === 0)
            .map((v) => (
              <text key={v} x={x(v)} y={TALL - 8} textAnchor={v === from ? "start" : v === to ? "end" : "middle"}>
                {v}
              </text>
            ))}
          <g className="jaws" style={{ transform: `translateX(${shut ? x(low) : 0}px)` }}>
            <path d={`M0 0V${BARS + BEAM}H-13V${BARS - 26}Z`} />
          </g>
          <g className="jaws" style={{ transform: `translateX(${shut ? x(high) : w}px)` }}>
            <path d={`M0 0V${BARS + BEAM}H13V${BARS - 26}Z`} />
          </g>
          {at !== undefined && !onMove && (
            <g className="jaws" style={{ transform: `translateX(${shut ? x(at) : w / 2}px)` }}>
              <path d={`M0 ${BARS + BEAM - 11}L7 ${BARS + BEAM}H-7Z`} />
            </g>
          )}
        </svg>
      )}
    </div>
  );
}
