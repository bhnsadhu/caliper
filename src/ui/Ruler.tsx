import { useEffect, useId, useMemo, useRef, useState } from "react";

interface Props {
  label: string;
  /** in the ruler's own unit */
  value: number;
  min: number;
  max: number;
  step: number;
  /** pixels between two ticks */
  gap: number;
  /** ticks between long marks, and between numbers */
  long: number;
  name: number;
  print: (v: number) => string;
  /** what to write under a numbered tick */
  tick?: (v: number) => string;
  read: (text: string) => number | null;
  onChange: (v: number) => void;
  hint?: string;
}

/** A ruler that slides under a fixed jaw. Flick it, drag it, type the number, or use the arrow keys. */
export function Ruler({ label, value, min, max, step, gap, long, name, print, tick, read, onChange, hint }: Props) {
  const id = useId();
  const strip = useRef<HTMLDivElement>(null);
  const mine = useRef(false);
  const drag = useRef<{ x: number; from: number; v: number; t: number; lastX: number } | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const count = Math.round((max - min) / step);
  const at = (v: number) => Math.round((v - min) / step) * gap;
  const snap = (v: number) => Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step));

  const marks = useMemo(() => {
    let short = "";
    let tall = "";
    const names: { x: number; text: string }[] = [];
    for (let i = 0; i <= count; i++) {
      const x = i * gap;
      const v = min + i * step;
      const k = Math.round(v / step);
      if (k % long === 0) tall += `M${x} 0V26`;
      else short += `M${x} 0V13`;
      if (k % name === 0) names.push({ x, text: (tick ?? String)(Number(v.toFixed(2))) });
    }
    return { short, tall, names };
  }, [count, gap, min, step, long, name, tick]);

  // follow the value when it was typed or set from outside, but never fight the finger
  useEffect(() => {
    const el = strip.current!;
    if (!mine.current && Math.abs(el.scrollLeft - at(value)) >= gap / 2) el.scrollLeft = at(value);
    mine.current = false;
  });

  const commit = (text: string) => {
    const v = read(text);
    if (v !== null) onChange(snap(v));
    setDraft(null);
  };
  return (
    <div className="ruler">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={draft ?? print(value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => draft !== null && commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          const by = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
          if (!by) return;
          e.preventDefault();
          setDraft(null);
          onChange(snap(value + by * step * (e.shiftKey ? 10 : 1)));
        }}
      />
      {hint && (
        <small id={`${id}-hint`} className="ruler-hint">
          {hint}
        </small>
      )}
      <div
        className="strip"
        ref={strip}
        aria-hidden="true"
        tabIndex={-1}
        onScroll={(e) => {
          const v = snap(min + (e.currentTarget.scrollLeft / gap) * step);
          if (v !== value) {
            mine.current = true;
            onChange(v);
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, from: e.currentTarget.scrollLeft, v: 0, t: e.timeStamp, lastX: e.clientX };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dt = Math.max(1, e.timeStamp - d.t);
          d.v = d.v * 0.6 + ((d.lastX - e.clientX) / dt) * 0.4;
          d.t = e.timeStamp;
          d.lastX = e.clientX;
          e.currentTarget.scrollLeft = d.from + d.x - e.clientX;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          const el = e.currentTarget;
          // a mouse has no flick of its own, so lend it one
          const still = Math.abs(e.clientX - d.x) < 3;
          const box = el.getBoundingClientRect();
          const to = still ? el.scrollLeft + e.clientX - box.left - box.width / 2 : el.scrollLeft + d.v * 180;
          el.scrollTo({ left: Math.round(to / gap) * gap, behavior: "smooth" });
        }}
      >
        <svg width={count * gap} height="62" viewBox={`0 0 ${count * gap} 62`}>
          <path d={marks.short} className="short" />
          <path d={marks.tall} className="tall" />
          {marks.names.map((n) => (
            <text key={n.x} x={n.x} y="50" textAnchor="middle">
              {n.text}
            </text>
          ))}
        </svg>
      </div>
      <svg className="jaw" width="22" height="40" viewBox="0 0 22 40" aria-hidden="true">
        <path d="M0 0H22V12L13 40H9L0 12Z" />
      </svg>
    </div>
  );
}
