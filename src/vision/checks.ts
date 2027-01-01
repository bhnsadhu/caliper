/** Pose points from the body model, as shares of the picture's width and height. */
export interface Point {
  x: number;
  y: number;
  v: number;
}
export type Issue = "nobody" | "head" | "feet" | "far" | "turn" | "arms" | "legs" | "lean";

/** What to tell someone in front of the camera, on screen and out loud, and what to say about a finished photo. */
export const SAY: Record<Issue, { show: string; say: string; photo: string }> = {
  nobody: { show: "Step into the picture", say: "Step into the picture.", photo: "No person found in that photo" },
  head: { show: "Your head is cut off. Step back", say: "Step back. I can't see your head.", photo: "The head is cut off in that photo" },
  feet: { show: "Your feet are cut off. Step back", say: "Step back. I can't see your feet.", photo: "The feet are cut off in that photo" },
  far: { show: "Come a little closer", say: "Come a little closer.", photo: "You are small in the photo" },
  turn: { show: "Face the camera", say: "Face the camera.", photo: "You are turned to one side in the photo" },
  arms: { show: "Arms out a little more", say: "Arms out a little more.", photo: "Your arms are close to your sides in the photo" },
  legs: { show: "Feet a little wider apart", say: "Feet a little wider apart.", photo: "Your feet are close together in the photo" },
  lean: { show: "Stand up straight", say: "Stand up straight.", photo: "You are leaning in the photo" },
};
/** Photos with these problems cannot be measured at all. The others only cost accuracy. */
export const BLOCKING: Issue[] = ["nobody", "head", "feet"];

const NOSE = 0, L_SH = 11, R_SH = 12, L_WR = 15, R_WR = 16, L_HIP = 23, R_HIP = 24, L_AN = 27, R_AN = 28, L_HEEL = 29, R_HEEL = 30;

/** The first thing wrong with how someone is standing, or null. `ratio` is picture width over height. */
export function check(p: Point[] | null, ratio: number): Issue | null {
  if (!p || p.length < 33) return "nobody";
  const seen = [L_SH, R_SH, L_HIP, R_HIP].filter((i) => p[i].v > 0.5).length;
  if (seen < 3) return "nobody";
  const midY = (a: number, b: number) => (p[a].y + p[b].y) / 2;
  const shoulder = midY(L_SH, R_SH);
  const heel = Math.max(p[L_HEEL].y, p[R_HEEL].y);
  // the crown sits about half as far above the nose as the nose is above the shoulders
  const crown = p[NOSE].y - (shoulder - p[NOSE].y) * 0.75;
  if (crown < 0.005) return "head";
  if (heel > 0.985 || Math.max(p[L_AN].v, p[R_AN].v) < 0.4) return "feet";
  const tall = heel - crown;
  if (tall < 0.5) return "far";
  const dx = (a: number, b: number) => (Math.abs(p[a].x - p[b].x) * ratio) / tall;
  const wide = dx(L_SH, R_SH);
  if (wide < 0.13) return "turn";
  if ((Math.abs(p[L_SH].y - p[R_SH].y) / tall) > 0.035) return "lean";
  const out = (wrist: number, hip: number) => ((p[wrist].x - p[hip].x) * Math.sign(p[hip].x - (p[L_HIP].x + p[R_HIP].x) / 2) * ratio) / tall;
  const low = (wrist: number, hip: number) => p[wrist].y > p[hip].y - 0.2 * tall;
  if ((low(L_WR, L_HIP) && out(L_WR, L_HIP) < 0.075) || (low(R_WR, R_HIP) && out(R_WR, R_HIP) < 0.075)) return "arms";
  if (dx(L_AN, R_AN) < 0.075) return "legs";
  return null;
}
