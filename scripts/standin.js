/**
 * Runs inside the page. Paints a stand-in person from the example outline and, on request, plays them
 * through a pretend camera, so the whole app can be tested without a photo of anybody.
 */
window.standIn = async (src) => {
  const image = await createImageBitmap(await (await fetch(src)).blob());
  const { width: w, height: h } = image;
  const c = new OffscreenCanvas(w, h).getContext("2d");
  c.drawImage(image, 0, 0);
  const on = c.getImageData(0, 0, w, h).data;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && on[(y * w + x) * 4] > 127;
  let [top, bottom, sum, mass] = [h, 0, 0, 0];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (inside(x, y)) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
  const tall = bottom - top;
  for (let y = Math.round(top + tall * 0.3); y < top + tall * 0.32; y++) for (let x = 0; x < w; x++) if (inside(x, y)) [sum, mass] = [sum + x, mass + 1];
  const mid = sum / mass;
  const blob = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
  const paint = (x, y) => {
    if (y < 0.045 || (y < 0.075 && Math.abs(x) > 0.036)) return [52, 38, 30];
    for (const s of [-1, 1]) {
      if (blob(x, y, s * 0.0165, 0.066, 0.0032, 0.0034)) return [40, 30, 25];
      if (blob(x, y, s * 0.0165, 0.066, 0.0068, 0.0036)) return [245, 245, 245];
      if (blob(x, y, s * 0.0165, 0.0585, 0.009, 0.0016)) return [60, 42, 32];
    }
    if (blob(x, y, 0, 0.082, 0.0052, 0.0068)) return [190, 140, 112];
    if (blob(x, y, 0, 0.099, 0.0125, 0.0032)) return [176, 92, 86];
    if (y > 0.955) return [235, 235, 235];
    if (y > 0.47 && y < 0.66 && Math.abs(x) < 0.17) return [62, 62, 66];
    if (y > 0.185 && (y < 0.33 || (y < 0.49 && Math.abs(x) < 0.155))) return [40, 62, 98];
    return [214, 168, 140];
  };
  const out = c.createImageData(w, h);
  for (let y = top; y < bottom; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      // darker towards the edges, like something round
      let d = 1;
      while (d < tall * 0.028 && inside(x - d, y) && inside(x + d, y) && inside(x, y - d) && inside(x, y + d)) d++;
      const light = 0.62 + 0.38 * Math.sqrt(Math.min(1, d / (tall * 0.028)));
      const [r, g, b] = paint((x - mid) / tall, (y - top) / tall);
      out.data.set([r * light, g * light, b * light, 255], (y * w + x) * 4);
    }
  c.putImageData(out, 0, 0);
  const person = await createImageBitmap(c.canvas, 0, top, w, tall);

  /** `size` is the person's height as a share of the picture's, `x` and `y` shift them, `nobody` leaves the room empty */
  const draw = (el, { size = 0.81, x = 0, y = 0, nobody = false } = {}) => {
    const g = el.getContext("2d");
    const { width, height } = el;
    const wall = g.createLinearGradient(0, 0, 0, height * 0.86);
    wall.addColorStop(0, "rgb(212,207,198)");
    wall.addColorStop(1, "rgb(188,183,175)");
    g.fillStyle = wall;
    g.fillRect(0, 0, width, height);
    g.fillStyle = "rgb(146,118,93)";
    g.fillRect(0, height * 0.86, width, height);
    if (nobody) return;
    const k = (height * size) / tall;
    g.drawImage(person, width * (0.5 + x) - mid * k, height * (0.913 + y) - tall * k, w * k, tall * k);
  };
  return { draw };
};
