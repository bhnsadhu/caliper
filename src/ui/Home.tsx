import { useEffect, useMemo, useRef, useState } from "react";
import { averageBody, type Sex } from "../body/rings";
import { girth, LEVEL, rowAt } from "../body/trace";
import type { Shot } from "../body/scene";
import { fatFromTape } from "../model/fat";
import { showHeight, showWeight, type Units } from "../lib/units";
import { tagsFor } from "./tags";

interface Someone {
  sex: Sex;
  age: number;
  h: number;
  w: number;
}
/** Six ordinary sizes. The figure drifts from one to the next, so no single body stands for everyone. */
const PEOPLE: Someone[] = [
  { sex: "female", age: 34, h: 165, w: 68 },
  { sex: "male", age: 41, h: 178, w: 93 },
  { sex: "female", age: 27, h: 173, w: 59 },
  { sex: "male", age: 63, h: 170, w: 76 },
  { sex: "female", age: 52, h: 160, w: 85 },
  { sex: "male", age: 29, h: 186, w: 79 },
];
const HOLD = 5200;

export interface Look {
  shot: Shot;
  label: string;
  /** large and small print on the stage */
  note: { big: string; small: string } | null;
  plate: boolean;
}

function lookAt(p: Someone, units: Units): Look {
  const rings = averageBody(p.sex, p.h, p.w);
  const at = (level: number) => {
    const r = rings.find((q) => q.row === rowAt(level) && q.part === "torso")!;
    return girth(r.a, r.b) * p.h;
  };
  const { fat } = fatFromTape(p, at(LEVEL.waist), p.sex === "female" && p.age < 60 ? at(LEVEL.hip) : null);
  const who = `${p.sex === "male" ? "man" : "woman"} of ${p.age}, ${showHeight(p.h, units)}, ${showWeight(p.w, units)}`;
  return {
    shot: { rings, size: p.h / 190, tags: tagsFor(rings, p.h, units, ["waist", "hip"]), jaws: { text: showHeight(p.h, units), marks: p.h / 10 }, lit: null, cut: null, head: 0.17, foot: matchMedia("(max-width: 819px)").matches ? 54 : 0 },
    label: `A figure made of stacked rings: the average ${who}, about ${Math.round(fat)} percent body fat.`,
    note: { big: `${Math.round(fat)}%`, small: `body fat in the average ${who}` },
    plate: false,
  };
}

export function Home({ units, onLook, onStart, onExample }: { units: Units; onLook: (l: Look) => void; onStart: () => void; onExample: () => void }) {
  const [who, setWho] = useState(0);
  const [part, setPart] = useState("top");
  const column = useRef<HTMLDivElement>(null);
  const looks = useMemo(() => PEOPLE.map((p) => lookAt(p, units)), [units]);

  useEffect(() => {
    const t = setInterval(() => setWho((n) => (n + 1) % PEOPLE.length), HOLD);
    return () => clearInterval(t);
  }, []);
  // the stage follows whichever section is in the middle of the screen
  useEffect(() => {
    const seen = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setPart((e.target as HTMLElement).dataset.part!)), { rootMargin: "-45% 0px -45% 0px" });
    column.current!.querySelectorAll<HTMLElement>("[data-part]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    const l = looks[who];
    onLook(part === "plate" ? { ...l, plate: true, note: null } : l);
  }, [looks, who, part, onLook]);

  return (
    <div ref={column}>
      <nav className="links">
        <a href="#how">How it works</a>
        <a href="#accuracy">How close</a>
        <a href="#questions">Questions</a>
        <a href="https://github.com/bhnsadhu/caliper">Code</a>
      </nav>
      <section className="hero" data-part="top">
        <div className="hero-words">
          <h1>Your body fat, from one photo</h1>
          <p className="lead">Caliper finds your outline, measures it, and tells you the number and how far off it could be. The photo never leaves your phone.</p>
          <p className="actions">
            <button className="go" onClick={onStart}>
              Take a photo
            </button>
            <button className="plain" onClick={onExample}>
              Try it on an example
            </button>
          </p>
        </div>
      </section>

      <section className="part" data-part="how" id="how">
        <h2>What happens to it</h2>
        <p>All of it in this tab. Switch on airplane mode before you take the photo, and it still works.</p>
        <Slip />
      </section>

      <section className="part" data-part="plate" id="idea">
        <h2>The idea is from 1528</h2>
        <p>
          Albrecht Dürer spent his last years on a book that measures people. On this page every head is the same four lines. Slide one up or down and it turns into someone else.
        </p>
        <p>Caliper does that to all of you. It cuts your outline into 96 slices, because where you are wide says far more than what you weigh: two people of the same height and weight can be 10 points apart.</p>
        <img className="plate-inline" src="/art/durer-1528.webp" width="1180" height="1924" alt="Six heads in profile drawn by Dürer, each crossed by the same horizontal lines at different heights." loading="lazy" />
      </section>
    </div>
  );
}

/** The whole trip as a receipt, with the times it really takes. */
function Slip() {
  return (
    <div className="slip">
      <h3>You</h3>
      <p>
        <span>Height, weight, age, sex</span>
        <i />
        <b>15 s</b>
      </p>
      <p>
        <span>Step back and hold still</span>
        <i />
        <b>10 s</b>
      </p>
      <h3>Your phone</h3>
      <p>
        <span>Finds your outline</span>
        <i />
        <b>0.1 s</b>
      </p>
      <p>
        <span>Takes 13 measurements</span>
        <i />
        <b>0.4 s</b>
      </p>
      <p>
        <span>Turns them into body fat</span>
        <i />
        <b>0.01 s</b>
      </p>
      <h3>Nobody</h3>
      <p>
        <span>Gets a copy of the photo</span>
        <i />
        <b>ever</b>
      </p>
      <p className="total">
        <span>Your number, and its range</span>
        <b>30 s</b>
      </p>
    </div>
  );
}
