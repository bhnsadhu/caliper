import { useEffect, useRef, useState } from "react";
import report from "../model/report.json";
import { useEntrance } from "./entrance";
import { Gauge } from "./Gauge";

const TOP = 55;
const LEFT = 40;
const FOOT = 52;
const one = (v: number) => v.toFixed(1);

/** Every dot is a person the networks had not seen, placed by what Caliper said and what the scanner said. */
function Dots() {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  const [on, setOn] = useState<number | null>(null);
  useEffect(() => {
    const fit = new ResizeObserver(([e]) => setSize(Math.max(0, e.contentRect.width - LEFT)));
    fit.observe(box.current!);
    return () => fit.disconnect();
  }, []);
  const dots = report.dots as [number, number, number][];
  const at = (v: number) => (v / TOP) * size;
  const pick = on === null ? null : dots[on];
  const find = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left - LEFT, size - (e.clientY - r.top)];
    let best = -1;
    let d = 30 ** 2;
    dots.forEach(([a, b], i) => {
      const q = (at(b) - x) ** 2 + (at(a) - y) ** 2;
      if (q < d) [d, best] = [q, i];
    });
    setOn(best < 0 ? null : best);
  };
  return (
    <figure className="dots" data-in="no">
      <div ref={box} onPointerMove={find} onPointerDown={find} onPointerLeave={() => setOn(null)}>
        {size > 0 && (
          <svg
            width={size + LEFT}
            height={size + FOOT}
            viewBox={`${-LEFT} 0 ${size + LEFT} ${size + FOOT}`}
            role="img"
            aria-label={`Scatter chart of ${dots.length} people. Caliper's estimates run close to the DXA scanner's numbers along the diagonal, missing by ${one(report.photo.all.miss)} points on average.`}
          >
            <path className="near" d={`M0 ${size - at(3)}L${size - at(3)} 0H${size}V${at(3)}L${at(3)} ${size}H0Z`} />
            {dots.map(([a, b], i) => (
              // every dot starts where a perfect answer would be and slides to where it really landed
              <circle key={i} cx={at(b)} cy={size - at(a)} r={i === on ? 8 : size < 480 ? 2.6 : 4} className={i === on ? "dot on" : "dot"} style={{ "--off": `${(at(a) - at(b)).toFixed(1)}px`, "--late": i % 24 } as React.CSSProperties} />
            ))}
            {[10, 20, 30, 40, 50].map((v) => (
              <g key={v}>
                <text x={at(v)} y={size + 24} textAnchor="middle">
                  {v}
                </text>
                <text x={-12} y={size - at(v) + 5} textAnchor="end">
                  {v}
                </text>
              </g>
            ))}
            <text x={size} y={size + 46} textAnchor="end">
              DXA scanner, %
            </text>
            <text x={4} y={16}>
              Caliper, %
            </text>
          </svg>
        )}
      </div>
      <figcaption>{pick ? `The scanner said ${one(pick[1])}%. Caliper said ${one(pick[0])}%.` : "Each dot is one person. Inside the pale band, Caliper was within 3 points."}</figcaption>
    </figure>
  );
}

export function Below({ onStart }: { onStart: () => void }) {
  const page = useRef<HTMLDivElement>(null);
  useEntrance(page);
  return (
    <div ref={page}>
      <section className="wide close-up" id="accuracy">
        <Gauge />
        <div className="wide-in">
          <div data-in="no">
            <p className="lead">
              On average, a photo misses by {one(report.photo.all.miss)} points. {Math.round(report.photo.all.within5 * 100)}% of people land within 5.
            </p>
            <p>
              All five were tried on the same {report.people.hips.toLocaleString("en-US")} adults, none of them seen in training. The two formulas had their usual bias on this scanner removed first, and RFM got a waist taped by the CDC's own staff, so this is them at their best.
            </p>
            <p>
              Most people are built much like others their size, and for them height and weight already come close. The photo is for everyone else. Take the fifth whose waists are furthest from usual for their size: it cuts their average miss from {one(report.unusual.size)} points to {one(report.unusual.photo)}.
            </p>
            <p>
              One honest gap: nobody has published photos next to DXA scans. So the photo half was tested on {report.girths.all.people} people with 3D-scanned girths, the fat half on CDC scans, and the chart joins the two by giving each CDC participant girths that are wrong in exactly the way the photo half was.
            </p>
          </div>
          <Dots />
        </div>
      </section>

      <section className="questions" id="questions">
        <div className="near" data-in="no">
          <h2>Fair questions</h2>
          <picture>
            <source media="(prefers-color-scheme: dark)" srcSet="/art/caliper-close-dark-half.webp 1200w, /art/caliper-close-dark.webp 2400w" sizes="(max-width: 819px) 160vw, 100vw" />
            <img src="/art/caliper-close.webp" srcSet="/art/caliper-close-half.webp 1200w, /art/caliper-close.webp 2400w" sizes="(max-width: 819px) 160vw, 100vw" width="2400" height="1160" alt="An old steel vernier caliper lying on its side, seen from close to its jaws." loading="lazy" />
          </picture>
        </div>
        <div className="answers" data-in="no">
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
            <b>Why two numbers?</b> The CDC found that its scanners read low and moves 5% of everyone's lean mass over to fat. A clinic's printout doesn't. Caliper leads with the clinic's number and shows the CDC's beside it, usually {Math.round(report.cdcGap[0])} to {Math.round(report.cdcGap[2])} points higher.
          </p>
          <p>
            <b>I lift. Is it fair to me?</b> Less than to most. Among the most muscular tenth of people it reads {one(report.muscular.bias)} points high on average, because an outline can't tell muscle from fat. A recent DXA scan fixes that: enter it once and every later photo is lined up with it.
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
        <p className="sign" aria-hidden="true" data-in="no">
          {[..."caliper"].map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </p>
        <p className="credits">
          Outlines and volunteers: <a href="https://registry.opendata.aws/bodym/">BodyM</a>, Amazon, CC BY-NC 4.0. Scans: NHANES, CDC. Person finder: MediaPipe, Google. Heads: Albrecht Dürer, Four Books on Human Proportion, 1528, The Metropolitan Museum of Art. Steel caliper:{" "}
          <a href="https://api.aucklandmuseum.com/id/humanhistory/object/608715">Auckland War Memorial Museum Tāmaki Paenga Hira, 2004.51.42</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, cut out and recoloured here. For adults. Not a medical device.
        </p>
      </footer>
    </div>
  );
}
