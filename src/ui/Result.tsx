import { useEffect, useMemo, useState } from "react";
import report from "../model/report.json";
import type { Girths } from "../body/trace";
import type { Capture } from "../lib/analyse";
import type { Profile, Saved } from "../lib/store";
import { showGirth, showWeight, readGirth } from "../lib/units";
import { estimate, type Group } from "../model/fat";
import { SAY } from "../vision/checks";
import type { Look } from "./Home";
import { Scale } from "./Scale";
import { Share } from "./Share";
import { tagsFor } from "./tags";

const GROUPS: [Group, string][] = [
  ["asian", "Asian"],
  ["black", "Black"],
  ["hispanic", "Hispanic"],
  ["mexican", "Mexican American"],
  ["white", "White"],
];
const LIST: [keyof Girths, string][] = [
  ["chest", "Chest"],
  ["waist", "Waist"],
  ["hip", "Hips"],
  ["thigh", "Thigh"],
  ["calf", "Calf"],
  ["bicep", "Upper arm"],
];
const one = (v: number) => v.toFixed(1);
/** A tape and a photo of one waist hardly ever differ by more than this, in cm: three standard deviations. Past it, one of them went wrong. */
const TOO_FAR = 13.5;

interface Props {
  me: Profile;
  onMe: (p: Profile) => void;
  capture: Capture;
  /** scanned girths, when this is the example */
  scanned?: Girths;
  earlier: Saved[];
  onSave: (s: Omit<Saved, "t" | "body">) => void;
  onForget: (t: number) => void;
  onLook: (l: Look) => void;
  onAgain: () => void;
}

export function Result({ me, onMe, capture, scanned, earlier, onSave, onForget, onLook, onAgain }: Props) {
  const [tape, setTape] = useState("");
  const [scan, setScan] = useState("");
  const [lit, setLit] = useState<keyof Girths | null>(null);
  const sex = me.sex!;
  const person = useMemo(() => ({ sex, age: me.age, h: me.h, w: me.w }), [sex, me.age, me.h, me.w]);
  /** the waist the photo shows, as a tape would read it */
  const shown = useMemo(() => estimate(person, capture.girths).waist, [person, capture]);
  const typed = readGirth(tape, me.units);
  const taped = typed && typed > 45 && typed < 180 ? typed : undefined;
  const far = taped !== undefined && Math.abs(taped - shown) > TOO_FAR;
  const waist = far ? undefined : taped;
  const now = useMemo(() => estimate(person, capture.girths, { waist, group: me.group, shift: me.shift }), [person, capture, waist, me.group, me.shift]);
  const plain = useMemo(() => estimate(person, capture.girths, { waist, group: me.group }), [person, capture, waist, me.group]);
  const { rings, girths } = capture;
  useEffect(() => {
    const tags = tagsFor(rings, me.units, lit && lit !== "waist" && lit !== "hip" ? ["waist", "hip", lit] : ["waist", "hip"], girths);
    const at = lit ? tags.findIndex((t) => t.title === (lit === "hip" ? "hips" : lit)) : -1;
    onLook({
      shot: { rings, size: 1, tags, jaws: null, lit: at < 0 ? null : at, cut: null },
      label: `Your outline as a figure made of stacked rings. Waist ${showGirth(girths.waist, me.units)}, hips ${showGirth(girths.hip, me.units)}.`,
      note: null,
      plate: false,
    });
  }, [rings, girths, lit, me.h, me.units, onLook]);

  const { fat, low, high } = now;
  useEffect(() => {
    if (!scanned) onSave({ fat, low, high, waist: now.waist, w: me.w });
  }, [scanned, fat, low, high, now.waist, me.w, onSave]);

  const band = report.bands[sex].find((b) => me.age >= b.from && me.age <= b.to) ?? report.bands[sex][report.bands[sex].length - 1];
  const above = band.share.reduce((s, v, i) => s + v * Math.min(1, Math.max(0, i + 1 - fat)), 0);
  const ends: [number, number] = sex === "male" ? [0, 50] : [5, 60];
  const people = `US ${sex === "male" ? "men" : "women"} aged ${band.from} to ${band.to}`;
  const before = earlier[1];
  const change = before ? fat - before.fat : 0;
  const scanValue = Number(scan.replace(",", "."));

  return (
    <section className="panel result">
      <h1 className="number">
        {one(fat)}%<span className="sr"> body fat</span>
      </h1>
      <p className="lead">
        Most likely between {Math.round(low)} and {Math.round(high)}. For two people in three, a clinic scan would land in that range.
      </p>
      <figure className="readout">
        <Scale from={ends[0]} to={ends[1]} low={low} high={high} at={fat} shares={band.share} label={`${one(fat)} percent, with jaws at ${one(low)} and ${one(high)}, over how body fat is spread among ${people}.`} />
        <figcaption>
          The bars are {people}. {Math.round(above * 100)}% of them carry more fat than this, {Math.round((1 - above) * 100)}% less.
        </figcaption>
      </figure>
      {capture.note && <p className="heads-up">{SAY[capture.note].photo}. This is still a fair reading, but another go could land closer.</p>}
      <Share rings={rings} fat={fat} low={low} high={high} />

      <h2>What it measured</h2>
      <ul className="girths">
        {LIST.map(([k, name]) => (
          <li key={k} onPointerEnter={() => setLit(k)} onPointerLeave={() => setLit(null)}>
            <span>{name}</span>
            <b>{showGirth(girths[k], me.units)}</b>
            {scanned && <small>{showGirth(scanned[k], me.units)} on the scanner</small>}
          </li>
        ))}
      </ul>
      <p>
        {scanned
          ? `This is one of the ${report.girths.all.people} volunteers kept out of training, so the scanner's own numbers are known. Their age wasn't written down. This reading assumes ${me.age}.`
          : `Girths are given the way a 3D body scanner takes them. Waist is usually off by about ${showGirth(report.girths.all.photo.waist, me.units)}.`}
      </p>
      <p>
        That makes {showWeight((fat / 100) * me.w, me.units)} of fat and {showWeight((1 - fat / 100) * me.w, me.units)} of everything else.
      </p>

      <h2>Two scales</h2>
      <p>
        {one(fat)}% is what a clinic's DXA scanner would print. The CDC shifts its own scans upward, so in its tables the same body reads <b>{one(now.cdc)}%</b>. Compare yourself with whichever one you are reading.
      </p>

      {!scanned && (
        <>
          <h2>Make it sharper</h2>
          <div className="sharper">
            <label>
              <span>Waist by tape, level with the top of your hip bones, after breathing out</span>
              <input inputMode="decimal" value={tape} onChange={(e) => setTape(e.target.value)} placeholder={showGirth(shown, me.units)} />
            </label>
            {taped && (
              <p role="status">
                {far
                  ? `That is a long way from your photo, which would read ${showGirth(shown, me.units)} on a tape, so it is left out. Check that the tape is level, or take the photo again in something tighter.`
                  : `On a tape, your photo would read ${showGirth(shown, me.units)}. People's own tapes miss by about as much as photos do, so Caliper uses ${showGirth(now.waist, me.units)}, in between.`}
              </p>
            )}
            <label>
              <span>Ancestry. At the same size, scans differ a little between groups</span>
              <select value={me.group ?? ""} onChange={(e) => onMe({ ...me, group: (e.target.value || undefined) as Group | undefined })}>
                <option value="">Leave it out</option>
                {GROUPS.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>A real DXA scan from the last month or so, in percent. Later photos are lined up with it</span>
              <input
                inputMode="decimal"
                value={scan}
                placeholder={me.shift === undefined ? "For example 21.4" : `Lined up, ${me.shift > 0 ? "+" : ""}${one(me.shift)}`}
                onChange={(e) => setScan(e.target.value)}
                onBlur={() => scanValue > 2 && scanValue < 65 && onMe({ ...me, shift: scanValue - plain.fat })}
              />
            </label>
            {me.shift !== undefined && (
              <p>
                <button
                  className="plain"
                  onClick={() => {
                    setScan("");
                    onMe({ ...me, shift: undefined });
                  }}
                >
                  Forget the scan
                </button>
              </p>
            )}
          </div>

          <h2>Your readings</h2>
          {before && (
            <p>
              {one(Math.abs(change))} points {change < 0 ? "lower" : "higher"} than last time. Two photos of the same body usually differ by about {one(now.repeat)}, so{" "}
              {Math.abs(change) > 2 * now.repeat ? "that is a real change." : "that could be the photo and not you."}
            </p>
          )}
          <ul className="readings">
            {earlier.map((s) => (
              <li key={s.t}>
                <span>{new Date(s.t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>
                <b>{one(s.fat)}%</b>
                <button className="plain" onClick={() => onForget(s.t)}>
                  Forget
                </button>
              </li>
            ))}
          </ul>
          <p>Kept in this browser only. The photo is already gone.</p>
        </>
      )}
      <p className="actions">
        <button className="go" onClick={onAgain}>
          {scanned ? "Now do yours" : "Take another"}
        </button>
      </p>
    </section>
  );
}
