// Draws the pictures shown when a link is shared, public/card.jpg and card-guess.jpg: node scripts/card.mjs <address of the dev server>
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(new URL("/robots.txt", base).href);
await page.setContent(`<!doctype html><style>
  @font-face { font-family: Archivo; src: url(/fonts/archivo.woff2); font-weight: 100 900; font-stretch: 62% 125% }
  * { margin: 0 }
  body { width: 1200px; height: 630px; overflow: hidden; background: #0a2a9e; color: #fff; font-family: Archivo; position: relative }
  img { position: absolute; top: 34px; left: 40px; height: 552px }
  canvas { position: absolute }
  p { position: absolute; white-space: nowrap }
  .say { top: 308px; left: 542px; font-size: 54px; line-height: 1.04; letter-spacing: -0.02em }
  .name { top: 418px; left: 530px; font-size: 180px; font-stretch: 125%; letter-spacing: -0.045em; line-height: 1 }
</style>
<img src="/art/caliper-beam.webp"><img id="slide" src="/art/caliper-slide.webp"><canvas width="1200" height="630" style="inset:0"></canvas>
<p class="say"></p><p class="name"></p>`);
await page.evaluate(async () => {
  await document.fonts.load("400 50px Archivo");
  await Promise.all([...document.images].map((i) => i.decode()));
  const { averageBody } = await import("/src/body/rings.ts");
  const { drawBody } = await import("/src/body/draw.ts");
  const { LOOK } = await import("/src/body/scene.ts");
  const { measuredRings } = await import("/src/body/trace.ts");
  const size = 552 / 940;
  const tall = 288;
  const all = averageBody("male", 178, 82);
  const at = measuredRings(all);
  const marks = new Map(["waist", "hip"].flatMap((k) => at.get(k).map((r) => [r, 1])));
  // every other slice, so it still reads when the picture is small
  const rings = all.filter((r) => r.row % 2 === 0 || marks.has(r)).filter((r) => marks.has(r) || !all.some((q) => marks.has(q) && q.part === r.part && Math.abs(q.row - r.row) === 1));
  // the jaws close until they touch the hands
  const open = 2 * Math.max(...all.map((r) => Math.abs(r.x) + r.a)) * tall + 4;
  document.querySelector("#slide").style.transform = `translateX(${open}px)`;
  const left = 40 + 201 * size;
  drawBody(document.querySelector("canvas").getContext("2d"), rings, { cx: left + open / 2, top: 294, scale: tall, yaw: 0, pitch: 0.16 }, { ...LOOK, line: "#ffffff", width: 1.3 }, marks);
});
for (const [file, say, name] of [
  ["card", "Your body fat,<br>from one photo", "caliper"],
  ["card-guess", "Guess my<br>body fat", "?%"],
]) {
  await page.evaluate(([say, name]) => {
    document.querySelector(".say").innerHTML = say;
    document.querySelector(".name").textContent = name;
  }, [say, name]);
  await page.screenshot({ path: `public/${file}.jpg`, type: "jpeg", quality: 88 });
}
await browser.close();
