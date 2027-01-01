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
    const el = view.current!;
    const draw = () => {
      // drawn at the size it is shown, so the thin lines stay lines
      const size = (el.clientWidth * Math.min(3, devicePixelRatio || 1)) / POSTER.w;
      if (!size) return;
      el.width = Math.round(POSTER.w * size);
      el.height = Math.round(POSTER.h * size);
      paintPoster(el.getContext("2d")!, { rings, fat, low, high, secret }, 0.45, size);
    };
    const fit = new ResizeObserver(draw);
    fit.observe(el);
    void document.fonts.ready.then(draw);
    return () => fit.disconnect();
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
      <canvas ref={view} role="img" aria-label={secret ? "Picture of your rings with the number left out" : "Picture of your rings with the number"} />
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
        </p>
        <p className="actions">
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
