import { useEffect, useRef, useState } from "react";
import { guessLink } from "../lib/pack";
import { canClip, hand, paintPoster, POSTER, posterClip, posterPicture } from "../lib/poster";
import type { Ring } from "../body/rings";

/** Something to send: a picture, a turning clip, or a link where friends guess before they see. */
export function Share({ rings, fat, low, high }: { rings: Ring[]; fat: number; low: number; high: number }) {
  const view = useRef<HTMLCanvasElement>(null);
  const [secret, setSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState("");
  useEffect(() => {
    let on = true;
    document.fonts.ready.then(() => on && paintPoster(view.current!.getContext("2d")!, { rings, fat, low, high, secret }, 0.45));
    return () => {
      on = false;
    };
  }, [rings, fat, low, high, secret]);

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    setTold("");
    try {
      setTold(await job());
    } catch {
      setTold("That didn't work in this browser.");
    }
    setBusy(false);
  };
  const poster = { rings, fat, low, high, secret };
  return (
    <div className="share">
      <canvas ref={view} width={POSTER.w} height={POSTER.h} role="img" aria-label={secret ? "Picture of your rings with the number left out" : "Picture of your rings with the number"} />
      <div>
        <h2>Send your rings</h2>
        <p>Only the rings are shared, never the photo.</p>
        <label className="check">
          <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
          <span>Leave the number out</span>
        </label>
        <p className="actions">
          <button
            className="go"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const url = guessLink(location.origin, rings, fat);
                if (matchMedia("(pointer: coarse)").matches && navigator.share) {
                  await navigator.share({ url, text: "Guess my body fat" }).catch(() => {});
                  return "";
                }
                await navigator.clipboard.writeText(url);
                return "Link copied. Whoever opens it guesses first, then sees.";
              })
            }
          >
            Let a friend guess
          </button>
          <button className="plain" disabled={busy} onClick={() => run(async () => (await hand(await posterPicture(poster)), ""))}>
            Save the picture
          </button>
          {canClip() && (
            <button className="plain" disabled={busy} onClick={() => run(async () => (await hand(await posterClip(poster)), ""))}>
              {busy ? "Working" : "Save a clip"}
            </button>
          )}
        </p>
        <p className="told" role="status">
          {told}
        </p>
      </div>
    </div>
  );
}
