import { useEffect, useRef, useState } from "react";
import { averageBody } from "../body/rings";
import type { Profile } from "../lib/store";
import { unlockVoice } from "../lib/say";
import { howFar, type Progress } from "../vision/engine";
import type { Look } from "./Home";
import { headroom } from "./narrow";

interface Props {
  me: Profile;
  /** why the last try didn't work */
  problem: string | null;
  loaded: Progress;
  onCamera: () => void;
  onFile: (f: File) => void;
  onLook: (l: Look) => void;
}

/** Before the picture: how to stand, shown by the figure and said in words. */
export function Photo({ me, problem, loaded, onCamera, onFile, onLook }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const canFilm = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  useEffect(() => {
    onLook({
      shot: { rings: averageBody(me.sex ?? "female", me.h, me.w), size: 1, tags: [], jaws: { text: "head to heels in the picture", marks: me.h / 10 }, lit: null, cut: null, head: headroom() },
      label: "A figure showing how to stand: facing you, arms held away from the body, feet apart.",
      note: null,
      plate: false,
    });
  }, [me.sex, me.h, me.w, onLook]);

  return (
    <section
      className="panel"
      data-over={over || undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
    >
      <h1>Stand like this</h1>
      {problem && (
        <p className="heads-up" role="alert">
          {problem}
        </p>
      )}
      <ul className="tips">
        <li>Underwear, or something tight. Loose clothes get measured as you.</li>
        <li>Arms away from your sides, feet apart.</li>
        <li>Phone upright at hip height, about {me.units === "metric" ? "two metres" : "seven feet"} away.</li>
        <li>Only you in the picture, head to heels.</li>
      </ul>
      <p className="actions">
        {canFilm && (
          <button
            className="go"
            onClick={() => {
              unlockVoice();
              onCamera();
            }}
          >
            Open the camera
          </button>
        )}
        <button className={canFilm ? "plain" : "go"} onClick={() => input.current!.click()}>
          Choose a photo
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFile(f);
          }}
        />
      </p>
      {canFilm && <p>The camera is hands-free. Lean the phone on something, step back, and it talks you into place and counts down.</p>}
      <p className="fine" role="status">
        {loaded.ready ? "Everything is loaded. From here on it works in airplane mode, if you would rather see for yourself that nothing is sent." : howFar(loaded)}
      </p>
    </section>
  );
}
