import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LEVEL, rowAt, type Girths } from "./body/trace";
import { analyse, openPhoto, Refused, type Capture, type Shots } from "./lib/analyse";
import { packRings, readGuess, toText } from "./lib/pack";
import { showGirth, type Units } from "./lib/units";
import { keepProfile, keepSaved, loadProfile, loadSaved, type Profile, type Saved } from "./lib/store";
import { Camera } from "./ui/Camera";
import { Below } from "./ui/Below";
import { Guess } from "./ui/Guess";
import { Home, type Look } from "./ui/Home";
import { Photo } from "./ui/Photo";
import { Result } from "./ui/Result";
import { Size } from "./ui/Size";
import { Stage, type StageHandle } from "./ui/Stage";
import { engine, useLoading } from "./vision/engine";
import { SAY } from "./vision/checks";
import sample from "./model/example.json";

type Step = "home" | "size" | "photo" | "camera" | "reading" | "result" | "guess";
const NOTHING: Look = { shot: { rings: [], size: 1, tags: [], jaws: null, lit: null, cut: null }, label: "", note: null, plate: false };
const READ_MS = 2400;

export function App() {
  const stage = useRef<StageHandle>(null);
  const [friend] = useState(() => readGuess(location.hash));
  const [step, setStep] = useState<Step>(friend ? "guess" : "home");
  const [me, setMeNow] = useState<Profile>(loadProfile);
  const [look, setLook] = useState<Look>(NOTHING);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [example, setExample] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved[]>(loadSaved);
  const [slice, setSlice] = useState(0);
  const loaded = useLoading();
  const stamp = useRef(0);

  const go = useCallback((s: Step, replace = false) => {
    setStep(s);
    history[replace ? "replaceState" : "pushState"]({ s }, "", s === "home" ? "/" : location.pathname + (s === "guess" ? location.hash : ""));
    scrollTo({ top: 0, behavior: "instant" });
  }, []);
  useEffect(() => {
    history.replaceState({ s: step }, "", location.href);
    const back = (e: PopStateEvent) => {
      const s = (e.state?.s ?? "home") as Step;
      // these two cannot be gone back into
      setStep(s === "camera" || s === "reading" ? "photo" : s);
    };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
    // only the first step matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setMe = useCallback((p: Profile) => {
    setMeNow(p);
    keepProfile(p);
  }, []);
  // fetch the models while the reader is busy with the rulers
  useEffect(() => {
    if (step === "size" || step === "photo") engine.warm().catch(() => {});
  }, [step]);

  const read = useCallback(
    async (input: Shots, who: Profile) => {
      setProblem(null);
      setSlice(0);
      setLook({ ...NOTHING, label: "Reading the photo." });
      go("reading");
      try {
        const c = await analyse(input, who.sex!, who.h, who.w);
        stamp.current = Date.now();
        setCapture(c);
        setLook({ ...NOTHING, label: "Your photo being cut into slices.", shot: { ...NOTHING.shot, rings: c.rings, cut: c.cut } });
        // let the stage take the shot before the cut starts
        await new Promise((r) => requestAnimationFrame(r));
        await stage.current!.read(READ_MS, setSlice);
        go("result", true);
      } catch (e) {
        if (!(e instanceof Refused)) console.error(e);
        setProblem(e instanceof Refused ? `${SAY[e.issue].show}. Caliper has to see all of you, head to heels.` : "Something went wrong while reading that photo. Try again, or try another one.");
        go("photo", true);
      }
    },
    [go],
  );
  const onFile = async (f: File) => {
    let image: ImageBitmap;
    try {
      image = await openPhoto(f);
    } catch {
      setProblem("This browser can't open that file. A JPG or PNG will work.");
      return;
    }
    setExample(false);
    void read({ images: [image], mirrored: false, drawn: false }, me);
  };
  const runExample = async () => {
    setExample(true);
    const image = await openPhoto(await (await fetch(sample.image)).blob());
    void read({ images: [image], mirrored: false, drawn: true }, { ...me, ...sampleBody });
  };

  const save = useCallback(
    (s: Omit<Saved, "t" | "body">) => {
      if (!capture) return;
      setSaved((all) => {
        const next = [{ ...s, t: stamp.current, body: toText(packRings(capture.rings)) }, ...all.filter((q) => q.t !== stamp.current)].slice(0, 60);
        keepSaved(next);
        return next;
      });
    },
    [capture],
  );
  const forget = (t: number) =>
    setSaved((all) => {
      const next = all.filter((q) => q.t !== t);
      keepSaved(next);
      return next;
    });

  const shown = useMemo(() => (example ? { ...me, ...sampleBody } : me), [example, me]);
  const start = () => go("size");
  return (
    <>
      <div className="split" data-step={step}>
        <Stage ref={stage} shot={look.shot} label={look.label}>
          <img className="plate" data-on={look.plate || undefined} src="/art/durer-1528.webp" width="1180" height="1924" alt="" loading="lazy" />
          {look.note && (
            <p className="note" key={look.note.small}>
              <b>{look.note.big}</b>
              <span>{look.note.small}</span>
            </p>
          )}
          {step === "camera" && (
            <Camera
              onClose={() => history.back()}
              onFail={(m) => {
                setProblem(m);
                go("photo", true);
              }}
              onShots={(s) => {
                setExample(false);
                void read(s, me);
              }}
            />
          )}
        </Stage>
        <main className="column">
          {step !== "home" && (
            <nav className="top">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  go("home");
                }}
              >
                caliper
              </a>
            </nav>
          )}
          {step === "home" && <Home units={me.units} onLook={setLook} onStart={start} onExample={runExample} />}
          {step === "size" && <Size me={me} onMe={setMe} onLook={setLook} onNext={() => go("photo")} example={runExample} />}
          {(step === "photo" || step === "camera") && (
            <Photo me={me} problem={problem} onCamera={() => go("camera")} onFile={(f) => void onFile(f)} onLook={setLook} />
          )}
          {step === "reading" && <Reading slice={slice} loaded={loaded} capture={capture} units={me.units} />}
          {step === "result" && capture && (
            <Result
              me={shown}
              onMe={setMe}
              capture={capture}
              scanned={example ? (sample.scanned as Girths) : undefined}
              earlier={saved}
              onSave={save}
              onForget={forget}
              onLook={setLook}
              onAgain={() => (example ? start() : go("photo"))}
            />
          )}
          {step === "guess" && friend && <Guess rings={friend.rings} fat={friend.fat} onLook={setLook} onStart={start} />}
        </main>
        {step === "home" && (
          <div className="wordmark" aria-hidden="true">
            <p>
              <span>caliper</span>
            </p>
            <p>
              <span>caliper</span>
            </p>
          </div>
        )}
      </div>
      {step === "home" && <Below onStart={start} />}
    </>
  );
}

const sampleBody = { sex: sample.sex as "male" | "female", age: sample.age, h: sample.h, w: sample.w, group: undefined, shift: undefined };

/** Row by row, what the cut passes on its way down. */
const PASSES: [keyof Girths, string, number][] = [
  ["bicep", "Upper arm", LEVEL.chest - 0.03],
  ["chest", "Chest", LEVEL.chest],
  ["waist", "Waist", LEVEL.waist],
  ["hip", "Hips", LEVEL.hip],
  ["thigh", "Thigh", LEVEL.thigh],
  ["calf", "Calf", LEVEL.calf],
];
function Reading({ slice, loaded, capture, units }: { slice: number; loaded: { got: number; all: number }; capture: Capture | null; units: Units }) {
  const waiting = loaded.got < loaded.all;
  const mb = (n: number) => (n / 1e6).toFixed(0);
  return (
    <section className="panel">
      <h1>{slice ? "Cutting slices" : "Finding you"}</h1>
      <p className="lead" role="status">
        {slice ? `${Math.min(96, slice + 1)} of 96` : waiting ? `Fetching the model first, ${mb(loaded.got)} of ${mb(loaded.all)} MB. It only happens once.` : "Tracing your outline."}
      </p>
      {slice > 0 && capture && (
        <ul className="passes">
          {PASSES.map(([k, name, level]) => (
            <li key={k} data-on={slice >= rowAt(level) || undefined}>
              <span>{name}</span>
              <b>{showGirth(capture.girths[k], units)}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
