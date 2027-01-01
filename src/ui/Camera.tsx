import { useEffect, useRef, useState } from "react";
import { engine } from "../vision/engine";
import { check, SAY, type Point } from "../vision/checks";
import { say } from "../lib/say";
import type { Shots } from "../lib/analyse";

/** How long someone has to stand right before the countdown starts, and how long each count lasts. */
const SETTLE = 700;
const BEAT = 750;
const FRAMES = 5;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Props {
  onShots: (s: Shots) => void;
  onClose: () => void;
  onFail: (message: string) => void;
}

/** Hands-free: prop the phone up, step back, and it talks you into place and takes the pictures itself. */
export function Camera({ onShots, onClose, onFail }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [hint, setHint] = useState("Starting the camera");
  const [count, setCount] = useState<number | null>(null);
  const [jaws, setJaws] = useState<{ top: number; bottom: number } | null>(null);
  const [flash, setFlash] = useState(false);
  const [sound, setSound] = useState(true);
  const loud = useRef(sound);
  loud.current = sound;

  useEffect(() => {
    let on = true;
    let stream: MediaStream | null = null;
    let lock: WakeLockSentinel | null = null;
    const small = document.createElement("canvas");

    /** Resolves with a burst of pictures once the person has stood right for long enough. */
    async function wait(): Promise<ImageBitmap[]> {
      const el = video.current!;
      let good = 0;
      let last: Point[] | null = null;
      let said = "";
      let saidAt = 0;
      let wrongSince = 0;
      let counted = 9;
      while (on) {
        const scale = 448 / Math.max(el.videoWidth, el.videoHeight);
        small.width = Math.round(el.videoWidth * scale);
        small.height = Math.round(el.videoHeight * scale);
        small.getContext("2d")!.drawImage(el, 0, 0, small.width, small.height);
        const p = await engine.pose(await createImageBitmap(small));
        const now = performance.now();
        const issue = check(p, small.width / small.height);
        const moved = p && last ? [11, 12, 15, 16, 23, 24, 27, 28].reduce((s, i) => s + Math.hypot(p[i].x - last![i].x, p[i].y - last![i].y), 0) / 8 : 1;
        last = p;
        setJaws(p && p[0].v > 0.5 ? { top: p[0].y - ((p[11].y + p[12].y) / 2 - p[0].y) * 0.95, bottom: Math.max(p[29].y, p[30].y, p[31].y, p[32].y) } : null);
        if (issue || moved > 0.02) {
          // one odd frame is not worth starting over for
          wrongSince ||= now;
          if (good && now - wrongSince < 260) continue;
          good = 0;
          counted = 9;
          setCount(null);
          const text = issue ? SAY[issue] : { show: "Hold still", say: "Hold still." };
          setHint(text.show);
          if (now - wrongSince > 900 && (text.say !== said || now - saidAt > 5000)) {
            say(text.say, loud.current);
            said = text.say;
            saidAt = now;
          }
          continue;
        }
        wrongSince = 0;
        good ||= now;
        const left = 3 - Math.floor((now - good - SETTLE) / BEAT);
        if (now - good < SETTLE) {
          setHint("Hold it there");
          continue;
        }
        if (left > 0) {
          if (left !== counted) {
            counted = left;
            setHint("Hold it there");
            setCount(left);
            say(String(left), loud.current);
          }
          continue;
        }
        setCount(null);
        setFlash(true);
        setTimeout(() => setFlash(false), 180);
        const out: ImageBitmap[] = [];
        for (let i = 0; i < FRAMES; i++) {
          out.push(await createImageBitmap(el));
          await pause(90);
        }
        return out;
      }
      return [];
    }

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      } catch (e) {
        if (!on) return;
        const no = (e as Error).name === "NotAllowedError";
        onFail(no ? "The browser isn't letting Caliper use the camera. Allow it in the address bar, or choose a photo." : "No camera found here. Choose a photo instead.");
        return;
      }
      if (!on) return stream.getTracks().forEach((t) => t.stop());
      const el = video.current!;
      el.srcObject = stream;
      await el.play().catch(() => {});
      lock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
      setHint(engine.ready ? "Prop the phone up and step back" : "Getting ready");
      try {
        await engine.warm();
        if (!on) return;
        say("Prop the phone up, and step back until I can see all of you.", loud.current);
        const images = await wait();
        if (!on) return;
        say("Got it.", loud.current);
        onShots({ images, mirrored: facing === "user", drawn: false });
      } catch {
        if (on) onFail("The camera view stopped working. Try again, or choose a photo.");
      }
    })();
    return () => {
      on = false;
      stream?.getTracks().forEach((t) => t.stop());
      lock?.release().catch(() => {});
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    };
    // restarting is only right when the reader switches cameras
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  return (
    <div className="camera">
      <div className="finder">
        <video ref={video} playsInline muted style={facing === "user" ? { transform: "scaleX(-1)" } : undefined} />
        {jaws && (
          <div className="snap" aria-hidden="true">
            <i style={{ top: `${Math.max(0, jaws.top) * 100}%` }} />
            <i style={{ top: `${Math.min(1, jaws.bottom) * 100}%` }} />
          </div>
        )}
        {flash && <div className="flash" />}
      </div>
      <p className="hint" role="status">
        {count ?? hint}
      </p>
      <div className="camera-bar">
        <button onClick={onClose}>Close</button>
        <button onClick={() => setFacing(facing === "user" ? "environment" : "user")}>Flip camera</button>
        <button aria-pressed={sound} onClick={() => setSound(!sound)}>
          {sound ? "Voice on" : "Voice off"}
        </button>
      </div>
    </div>
  );
}
