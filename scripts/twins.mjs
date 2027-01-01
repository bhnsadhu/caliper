// Cuts the two people of one size into rings for the front page: node scripts/twins.mjs <address of the dev server>
// Run ml/export.py first. It writes their outlines and what the networks read off them.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const people = JSON.parse(readFileSync("ml/data/twins.json", "utf8"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
await page.goto(new URL("/robots.txt", process.argv[2] ?? "http://localhost:5173/").href);
const rows = await page.evaluate(async (people) => {
  const { traceBody } = await import("/src/body/trace.ts");
  const { packRings, toText } = await import("/src/lib/pack.ts");
  const { COLS_IN, ROWS_IN } = await import("/src/vision/silhouette.ts");
  return people.map(({ sex, h, w, girths, outline }) => {
    const px = new Float32Array(ROWS_IN * COLS_IN);
    for (let i = 0, at = 0; i < outline.length; at += outline[i + 1], i += 2) px.fill(outline[i] / 255, at, at + outline[i + 1]);
    return { h, w, waist: girths.waist, hip: girths.hip, body: toText(packRings(traceBody({ w: COLS_IN, px }, sex, h, w, girths))) };
  });
}, people);
await browser.close();
writeFileSync("src/model/twins.json", `[\n${rows.map((r) => `  ${JSON.stringify(r)}`).join(",\n")}\n]\n`);
