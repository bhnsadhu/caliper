import { useEffect, useMemo, useState } from "react";
import { averageBody } from "../body/rings";
import type { Profile } from "../lib/store";
import { typical } from "../model/typical";
import { clamp, fromInches, fromPounds, inches, LIMITS, pounds, readHeight, readWeight, showHeight, showWeight } from "../lib/units";
import type { Look } from "./Home";
import { headroom, narrow } from "./narrow";
import { Ruler } from "./Ruler";
import { tagsFor } from "./tags";

const [H0, H1] = LIMITS.height;
const [W0, W1] = LIMITS.weight;
const [A0, A1] = LIMITS.age;
const feet = (v: number) => (v % 12 ? `${Math.floor(v / 12)}'${v % 12}"` : `${v / 12} ft`);

export function Size({ me, onMe, onLook, onNext, example }: { me: Profile; onMe: (p: Profile) => void; onLook: (l: Look) => void; onNext: () => void; example: () => void }) {
  const [asked, setAsked] = useState(false);
  const metric = me.units === "metric";
  const look = useMemo<Look>(() => {
    const rings = averageBody(me.sex ?? "female", me.h, me.w);
    return {
      shot: { rings, size: me.h / 200, tags: me.sex && !narrow() ? tagsFor(rings, me.units, ["waist", "hip"], typical({ ...me, sex: me.sex })).map((t) => ({ ...t, title: `average ${t.title}` })) : [], jaws: { text: showHeight(me.h, me.units), marks: me.h / 10 }, lit: null, cut: null, head: headroom() },
      label: `A figure made of stacked rings, the average person of ${showHeight(me.h, me.units)} and ${showWeight(me.w, me.units)}.`,
      note: null,
      plate: false,
    };
  }, [me]);
  useEffect(() => onLook(look), [look, onLook]);

  const set = (p: Partial<Profile>) => onMe({ ...me, ...p });
  const height = metric
    ? { value: me.h, min: H0, max: H1, step: 0.5, gap: 9, long: 10, name: 10, print: (v: number) => showHeight(v, "metric"), read: (s: string) => readHeight(s, "metric"), onChange: (v: number) => set({ h: v }) }
    : {
        value: Math.round(inches(me.h) * 2) / 2, min: Math.ceil(inches(H0)), max: Math.floor(inches(H1)), step: 0.5, gap: 13, long: 2, name: 6, tick: feet,
        print: (v: number) => showHeight(fromInches(v), "imperial"),
        read: (s: string) => { const c = readHeight(s, "imperial"); return c === null ? null : inches(c); },
        onChange: (v: number) => set({ h: fromInches(v) }),
      }; // prettier-ignore
  const weight = metric
    ? { value: me.w, min: W0, max: W1, step: 0.5, gap: 9, long: 10, name: 10, print: (v: number) => showWeight(v, "metric"), read: (s: string) => readWeight(s, "metric"), onChange: (v: number) => set({ w: v }) }
    : {
        value: Math.round(pounds(me.w)), min: Math.ceil(pounds(W0)), max: Math.floor(pounds(W1)), step: 1, gap: 9, long: 10, name: 10,
        print: (v: number) => showWeight(fromPounds(v), "imperial"),
        read: (s: string) => { const k = readWeight(s, "imperial"); return k === null ? null : pounds(k); },
        onChange: (v: number) => set({ w: clamp(fromPounds(v), LIMITS.weight) }),
      }; // prettier-ignore

  return (
    <section className="panel">
      <h1>Your size</h1>
      <p>It sets the scale of your outline and decides which scans you are compared with. It stays in this browser.</p>

      <fieldset className="pick">
        <legend>Sex</legend>
        {(["female", "male"] as const).map((s) => (
          <label key={s}>
            <input type="radio" name="sex" checked={me.sex === s} onChange={() => set({ sex: s, group: undefined, shift: undefined })} />
            <span>{s === "male" ? "Male" : "Female"}</span>
          </label>
        ))}
        {asked && !me.sex && (
          <p className="ask" role="alert">
            Pick one. Fat is carried differently, so the scans are split this way.
          </p>
        )}
      </fieldset>

      <Ruler label="Height" {...height} key={`h-${me.units}`} />
      <Ruler label="Weight" {...weight} key={`w-${me.units}`} />
      <Ruler label="Age" value={me.age} min={A0} max={A1} step={1} gap={16} long={5} name={5} print={String} read={(s) => Number.parseInt(s, 10) || null} onChange={(age) => set({ age })} />

      <p className="actions">
        <button className="go" onClick={() => (me.sex ? onNext() : setAsked(true))}>
          Next: the photo
        </button>
        <button className="plain" onClick={() => set({ units: metric ? "imperial" : "metric" })}>
          {metric ? "Use feet and pounds" : "Use cm and kg"}
        </button>
      </p>
      <p className="fine">
        No photo at hand?{" "}
        <button className="plain" onClick={example}>
          Try an example
        </button>
      </p>
    </section>
  );
}
