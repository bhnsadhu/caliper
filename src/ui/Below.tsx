import { useState } from "react";
import report from "../model/report.json";

const ALL = [0, 55] as const;
const SIZE = 640;
const at = (v: number) => ((v - ALL[0]) / (ALL[1] - ALL[0])) * SIZE;
const one = (v: number) => v.toFixed(1);

/** Every dot is a person the networks had not seen, placed by what Caliper said and what the scanner said. */
function Dots() {
  const [on, setOn] = useState<number | null>(null);
  const dots = report.dots as [number, number, number][];
  const pick = on === null ? null : dots[on];
  return (
    <figure className="dots">
      <svg
        viewBox={`-44 -8 ${SIZE + 52} ${SIZE + 56}`}
        role="img"
        aria-label={`Scatter chart of ${dots.length} people. Caliper's estimates run close to the DXA scanner's numbers along the diagonal, missing by ${one(report.photo.all.miss)} points on average.`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const k = (SIZE + 52) / box.width;
          const x = (e.clientX - box.left) * k - 44;
          const y = SIZE - ((e.clientY - box.top) * k - 8);
          let best = -1;
          let d = 26 ** 2;
          dots.forEach(([a, b], i) => {
            const q = (at(b) - x) ** 2 + (at(a) - y) ** 2;
            if (q < d) [d, best] = [q, i];
          });
          setOn(best < 0 ? null : best);
        }}
        onPointerLeave={() => setOn(null)}
      >
        <path className="near" d={`M0 ${SIZE - at(3)}L${SIZE - at(3)} 0H${SIZE}V${at(3)}L${at(3)} ${SIZE}H0Z`} />
        {dots.map(([a, b], i) => (
          <circle key={i} cx={at(b)} cy={SIZE - at(a)} r={i === on ? 8 : 4} className={i === on ? "dot on" : "dot"} />
        ))}
        {[10, 20, 30, 40, 50].map((v) => (
          <g key={v}>
            <text x={at(v)} y={SIZE + 24} textAnchor="middle">
              {v}
            </text>
            <text x={-12} y={SIZE - at(v) + 5} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        <text x={SIZE} y={SIZE + 46} textAnchor="end">
          DXA scanner, %
        </text>
        <text x={4} y={12}>
          Caliper, %
        </text>
      </svg>
      <figcaption>{pick ? `The scanner said ${one(pick[1])}%. Caliper said ${one(pick[0])}%.` : "Point at a dot. The pale band is within 3 points."}</figcaption>
    </figure>
  );
}

const ROWS: [string, number][] = [
  ["Caliper, from a photo", report.photo.all.miss],
  ["The same, if you tape your own waist and hips", report.tape.all.miss],
  ["Height and waist formula (RFM)", report.rfm.all.fair],
  ["BMI formula", report.bmi.all.fair],
];

export function Below({ onStart }: { onStart: () => void }) {
  const worst = Math.max(...ROWS.map((r) => r[1]));
  return (
    <>
      <section className="wide close-up" id="accuracy">
        <div className="wide-in">
          <div>
            <h2>How close it gets</h2>
            <p className="lead">
              On average it misses a hospital DXA scanner by {one(report.photo.all.miss)} points. {Math.round(report.photo.all.within5 * 100)}% of people land within 5.
            </p>
            <ul className="misses">
              {ROWS.map(([name, v]) => (
                <li key={name}>
                  <span>{name}</span>
                  <b>{one(v)}</b>
                  <i style={{ width: `${(v / worst) * 100}%` }} />
                </li>
              ))}
            </ul>
            <p>
              Average miss in points, on the same {report.people.hips.toLocaleString("en-US")} adults, none of them seen in training. The two formulas had their usual bias on this scanner removed first, so this is them at their best.
            </p>
            <p>
              One honest gap: nobody has published photos next to DXA scans. So the photo half was tested on {report.girths.all.people} people with 3D-scanned girths, the fat half on CDC scans, and the chart joins the two by giving each CDC participant girths that are wrong in exactly the way the photo half was.
            </p>
          </div>
          <Dots />
        </div>
      </section>

      <section className="wide questions" id="questions">
        <h2>Fair questions</h2>
        <div className="answers">
          <p>
            <b>Where does my photo go?</b> Nowhere. The model comes to your browser and the photo stays there. There is no server to send it to, and it is gone when you close the page.
          </p>
          <p>
            <b>What should I wear?</b> Underwear, or something tight. Caliper only sees an outline, and a loose shirt is part of it.
          </p>
          <p>
            <b>Can I use an old photo?</b> Yes, if it shows you from head to heels, facing the camera, with your arms off your sides.
          </p>
          <p>
            <b>Why two numbers?</b> The CDC found that its scanners read low and moves 5% of everyone's lean mass over to fat. A clinic's printout doesn't. Caliper leads with the clinic's number and shows the CDC's beside it, usually 3 to 4 points higher.
          </p>
          <p>
            <b>I lift. Is it fair to me?</b> Less than to most. Among the most muscular tenth of people it reads about 2 points high, because an outline can't tell muscle from fat. A recent DXA scan fixes that: enter it once and every later photo is lined up with it.
          </p>
          <p>
            <b>Will it notice progress?</b> Two photos of the same body usually land within {one(report.photo.repeat * Math.SQRT2)} points of each other. Bigger moves than about twice that are real.
          </p>
          <p>
            <b>Why does it ask my sex?</b> Men and women carry fat in different places, and the scans it learned from come in those two groups. If neither fits you, run it both ways. The truth is likely between them.
          </p>
          <p>
            <b>Who is it wrong for?</b> Anyone under 18, anyone pregnant, and anyone who can't stand with both arms and legs in view. None of them were in the data, so it would be making things up.
          </p>
          <p>
            <b>Is it medical advice?</b> No. It is an estimate with an error bar. What your body needs is a question for a person who knows you.
          </p>
          <p>
            <b>Who made the data?</b> Amazon's BodyM: outlines and 3D scans of 2,505 volunteers. The CDC's NHANES: {report.people.scans.toLocaleString("en-US")} adults, taped and scanned between 1999 and 2018.
          </p>
        </div>
      </section>

      <footer className="foot">
        <p className="lead">About half a minute, and nobody sees the photo but you.</p>
        <p className="actions">
          <button className="go" onClick={onStart}>
            Take a photo
          </button>
          <a className="plain" href="https://github.com/bhnsadhu/caliper">
            Code and training scripts
          </a>
        </p>
        <p className="sign" aria-hidden="true">
          caliper
        </p>
        <p className="credits">
          Outlines: BodyM, Amazon, CC BY-NC 4.0. Scans: NHANES, CDC. Person finder: MediaPipe, Google. Heads: Albrecht Dürer, Four Books on Human Proportion, 1528, The Metropolitan Museum of Art. For adults. Not a medical device.
        </p>
      </footer>
    </>
  );
}
