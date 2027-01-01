import { useEffect, useMemo, useState } from "react";
import type { Ring } from "../body/rings";
import type { Look } from "./Home";
import { Scale } from "./Scale";

/** Opened from a friend's link: their rings, your guess, then the answer. */
export function Guess({ rings, fat, onLook, onStart }: { rings: Ring[]; fat: number; onLook: (l: Look) => void; onStart: () => void }) {
  const [at, setAt] = useState(30);
  const [done, setDone] = useState(false);
  const look = useMemo<Look>(
    () => ({
      shot: { rings, size: 1, tags: [], jaws: null, lit: null, cut: null },
      label: "A friend's outline as a figure made of stacked rings.",
      note: done ? { big: `${fat.toFixed(1)}%`, small: "What Caliper read from their photo" } : null,
      plate: false,
    }),
    [rings, fat, done],
  );
  useEffect(() => onLook(look), [look, onLook]);
  const off = Math.abs(at - fat);
  return (
    <section className="panel">
      {!done ? (
        <>
          <h1>Guess the body fat</h1>
          <p className="lead">A friend sent you their rings. Turn them round, then slide the caliper to your guess.</p>
          <p className="number small">{at % 1 ? at : `${at}.0`}%</p>
          <figure className="readout">
            <Scale from={0} to={60} low={at} high={at} at={at} onMove={setAt} label="Your guess" />
          </figure>
          <p className="actions">
            <button className="go" onClick={() => setDone(true)}>
              Lock it in
            </button>
          </p>
        </>
      ) : (
        <>
          <h1>{off < 1 ? "Spot on" : off < 3 ? "Close" : off < 7 ? "Not far off" : "Way off"}</h1>
          <p className="lead">
            You said {at}%. Caliper read {fat.toFixed(1)}% from their photo, {off < 0.05 ? "the same" : `${off.toFixed(1)} points ${fat > at ? "higher" : "lower"}`}.
          </p>
          <figure className="readout">
            <Scale from={0} to={60} low={Math.min(at, fat)} high={Math.max(at, fat)} at={fat} label={`Your guess ${at} percent, the reading ${fat.toFixed(1)} percent`} />
          </figure>
          <p className="actions">
            <button className="go" onClick={onStart}>
              Now do yours
            </button>
          </p>
        </>
      )}
      <p className="fine">Their rings and number travelled inside the link itself. No server has seen them.</p>
    </section>
  );
}
