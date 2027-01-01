// Walks through the real app in Chrome with a pretend camera: node scripts/e2e.mjs [address] [home|example|photos|camera|friends]
// Without an address it serves the production build from dist/.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const SCANNED = JSON.parse(readFileSync("src/model/example.json", "utf8"));
const standIn = readFileSync("scripts/standin.js", "utf8");
let base = process.argv[2];
let server;
if (!base) {
  server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", "5398", "--strictPort", "--bypass-lock"], { stdio: ["ignore", "ignore", "inherit"] });
  base = "http://localhost:5398/";
  for (let i = 0; i < 150 && !(await fetch(base).catch(() => null))?.ok; i++) await new Promise((r) => setTimeout(r, 200));
}
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
let failed = 0;
const ok = (what, pass, seen = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "pass" : "FAIL"}  ${what}${seen === "" ? "" : `  (${seen})`}`);
};

/** A fresh visitor. Every request and every complaint from the page is written down. */
async function visit(path = "", size = { width: 390, height: 844 }) {
  const context = await browser.newContext({ viewport: size, locale: "en-GB", reducedMotion: "no-preference" });
  const page = await context.newPage();
  const log = { asked: [], errors: [] };
  page.on("request", (r) => log.asked.push(`${r.method()} ${r.url()}`));
  page.on("pageerror", (e) => log.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && log.errors.push(m.text()));
  await page.addInitScript(standIn);
  await page.goto(base + path);
  return { context, page, log };
}
async function giveSize(page) {
  await page.getByRole("button", { name: "Take a photo" }).first().click();
  await page.getByText(SCANNED.sex === "male" ? "Male" : "Female", { exact: true }).click();
  for (const [name, value] of [["Height", SCANNED.h], ["Weight", SCANNED.w], ["Age", SCANNED.age]]) {
    await page.getByLabel(name, { exact: true }).fill(String(value));
    await page.keyboard.press("Enter");
  }
  await page.getByRole("button", { name: "Next: the photo" }).click();
}
const girth = async (page, name) => Number.parseFloat(await page.locator(".girths li", { hasText: name }).locator("b").innerText());
const number = async (page) => Number.parseFloat(await page.locator(".number").innerText());
const picture = (page, w, h, pose = {}) =>
  page.evaluate(
    async ([w, h, pose]) => {
      const el = Object.assign(document.createElement("canvas"), { width: w, height: h });
      (await (window.someone ??= window.standIn("/example/outline.png"))).draw(el, pose);
      return el.toDataURL("image/jpeg", 0.92).split(",")[1];
    },
    [w, h, pose],
  );
const choose = async (page, jpg) => page.locator("input[type=file]").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpg, "base64") });

async function home() {
  const { context, page, log } = await visit("", { width: 1280, height: 800 });
  const report = JSON.parse(readFileSync("src/model/report.json", "utf8"));
  const jaws = page.getByRole("slider", { name: "The miss you would accept" });
  const bar = async () => Number.parseInt(await page.locator(".misses b").first().innerText());
  await jaws.scrollIntoViewIfNeeded();
  const average = (Math.round(report.photo.all.miss * 10) / 10).toFixed(1);
  const opened = await page.waitForFunction((v) => document.querySelector(".gauge b").textContent === v, average, { timeout: 5000 }).then(() => true, () => false);
  ok("home: the jaws open to the average miss by themselves", opened && (await bar()) === report.reach.photo[average * 10], `${average} points, ${await bar()}% inside`);
  const box = await jaws.boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3 + 60, box.y + box.height * 0.3, { steps: 6 });
  await page.mouse.up();
  const dragged = Number(await jaws.getAttribute("aria-valuenow"));
  ok("home: dragging opens them further", Math.abs(dragged - average - 60 / (box.width * (141.87 / 2378))) < 0.11, `${dragged} points`);
  await jaws.focus();
  await page.keyboard.press("End");
  ok("home: so do the keys", (await bar()) === report.reach.photo[50], `${await jaws.getAttribute("aria-valuenow")} points, ${await bar()}% inside`);
  const [first, second] = [page.getByRole("button", { name: /^Waist/ }).first(), page.getByRole("button", { name: /^Waist/ }).last()];
  await second.click();
  await page.waitForTimeout(3000);
  ok("home: a chosen man stays chosen", (await second.getAttribute("aria-pressed")) === "true" && (await first.getAttribute("aria-pressed")) === "false");
  ok("home: no errors", !log.errors.length, log.errors.join(" | "));
  await context.close();
}

async function example() {
  const { context, page, log } = await visit();
  await page.getByRole("button", { name: "Try it on an example" }).click();
  await page.locator(".number").waitFor({ timeout: 60_000 });
  const fat = await number(page);
  ok("example: a believable number", fat > 8 && fat < 30, `${fat}%`);
  ok("example: waist within 3 cm of the scanner", Math.abs((await girth(page, "Waist")) - SCANNED.scanned.waist) < 3, `${await girth(page, "Waist")} against ${SCANNED.scanned.waist} cm`);
  ok("example: nothing from another site", log.asked.every((r) => r.includes(base) || r.includes("blob:") || r.includes("data:")));
  ok("example: nothing sent, only fetched", log.asked.every((r) => r.startsWith("GET ")));
  await page.goBack();
  ok("example: back goes home", await page.getByRole("heading", { name: "Your body fat, from one photo" }).isVisible());
  ok("example: no errors", !log.errors.length, log.errors.join(" | "));
  await context.close();
}

async function photos() {
  const { context, page, log } = await visit();
  await giveSize(page);
  await page.getByText("Everything is loaded").waitFor({ timeout: 60_000 });
  const jpgs = [];
  for (const [w, h] of [[1001, 1501], [577, 1023], [2400, 3200]]) jpgs.push([w, h, await picture(page, w, h)]);
  const empty = await picture(page, 800, 1200, { nobody: true });
  const close = await picture(page, 800, 1200, { size: 1.2, y: 0.25 });
  // from here on there is no network at all
  await context.setOffline(true);
  log.asked.length = 0;
  for (const [w, h, jpg] of jpgs) {
    await choose(page, jpg);
    await page.locator(".number").waitFor({ timeout: 30_000 });
    const waist = await girth(page, "Waist");
    ok(`photo ${w} x ${h}, offline: waist within 3 cm of the scanner`, Math.abs(waist - SCANNED.scanned.waist) < 3, `${waist} cm, ${await number(page)}%`);
    await page.getByRole("button", { name: "Take another" }).click();
  }
  ok("photos: nothing was asked of any server", log.asked.filter((r) => !/blob:|data:/.test(r)).length === 0, log.asked.slice(0, 3).join(" "));
  await choose(page, empty);
  ok("empty room: says so", await page.getByRole("alert").filter({ hasText: "No person" }).waitFor({ timeout: 20_000 }).then(() => true, () => false));
  await choose(page, close);
  await page.waitForTimeout(300);
  ok("cut off: says what is missing", await page.getByRole("alert").filter({ hasText: "cut off" }).waitFor({ timeout: 20_000 }).then(() => true, () => false));
  await page.locator("input[type=file]").setInputFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") });
  ok("not a picture: says so", await page.getByRole("alert").filter({ hasText: "can't open" }).waitFor({ timeout: 5000 }).then(() => true, () => false));
  ok("photos: no errors", !log.errors.length, log.errors.join(" | "));
  await context.close();
}

async function camera() {
  const { context, page, log } = await visit();
  await page.evaluate(() => {
    const el = Object.assign(document.createElement("canvas"), { width: 720, height: 1280 });
    const start = performance.now();
    window.spoken = [];
    window.speechSynthesis.speak = (u) => u.text && window.spoken.push(u.text);
    navigator.mediaDevices.getUserMedia = async (want) => {
      if (want.audio) throw new Error("asked for a microphone");
      const someone = await window.standIn("/example/outline.png");
      const loop = () => {
        // stands too close first, then steps back and sways a little like a real person
        const t = (performance.now() - start) / 1000;
        const back = window.stepBack ? Math.min(1, (performance.now() - window.stepBack) / 1200) : 0;
        someone.draw(el, { size: 1.25 - 0.44 * back, y: 0.3 * (1 - back), x: Math.sin(t) * 0.002 });
        requestAnimationFrame(loop);
      };
      loop();
      return (window.stream = el.captureStream(30));
    };
  });
  await giveSize(page);
  await page.getByRole("button", { name: "Open the camera" }).click();
  const hint = page.locator(".hint");
  await hint.filter({ hasText: "cut off" }).waitFor({ timeout: 60_000 });
  ok("camera: asks someone too close to step back", true, await hint.innerText());
  await page.waitForTimeout(1200);
  await page.evaluate(() => (window.stepBack = performance.now()));
  const counted = await hint.filter({ hasText: /^[321]$/ }).waitFor({ timeout: 20_000 }).then(() => true, () => false);
  ok("camera: counts down once they stand right", counted);
  await page.locator(".number").waitFor({ timeout: 30_000 });
  ok("camera: waist within 3 cm of the scanner", Math.abs((await girth(page, "Waist")) - SCANNED.scanned.waist) < 3, `${await girth(page, "Waist")} cm, ${await number(page)}%`);
  ok("camera: turned off afterwards", await page.evaluate(() => window.stream.getTracks().every((t) => t.readyState === "ended")));
  ok("camera: spoke the directions", await page.evaluate(() => window.spoken.some((s) => s.includes("step back")) && window.spoken.includes("3")), (await page.evaluate(() => window.spoken)).join(" / "));
  ok("camera: no errors", !log.errors.length, log.errors.join(" | "));
  await context.close();
}

async function friends() {
  const { context, page } = await visit();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Try it on an example" }).click();
  await page.locator(".number").waitFor({ timeout: 60_000 });
  const fat = await number(page);
  await page.getByRole("button", { name: "Let a friend guess" }).click();
  await page.getByText("Link copied").waitFor({ timeout: 5000 });
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save the picture" }).click()]);
  ok("friends: a picture to keep", download.suggestedFilename() === "caliper.png");
  await context.close();

  const friend = await visit(new URL(link).hash);
  await friend.page.getByRole("heading", { name: "Guess the body fat" }).waitFor({ timeout: 5000 });
  const text = await friend.page.locator("main").innerText();
  ok("friends: the number is not given away", !text.includes(String(fat)));
  const slider = friend.page.getByRole("slider");
  await slider.focus();
  for (let i = 0; i < 4; i++) await friend.page.keyboard.press("PageDown");
  await friend.page.getByRole("button", { name: "Lock it in" }).click();
  ok("friends: then the answer", (await friend.page.locator("main").innerText()).includes(`${fat.toFixed(1)}%`), await friend.page.locator("h1").innerText());
  ok("friends: no errors", !friend.log.errors.length, friend.log.errors.join(" | "));
  await friend.context.close();
}

const only = process.argv[3];
const parts = { home, example, photos, camera, friends };
await Promise.all(Object.entries(parts).filter(([k]) => !only || only === k).map(([k, run]) => run().catch((e) => ok(`${k} finished`, false, e.message.split("\n").slice(0, 3).join(" ")))));
await browser.close();
server?.kill();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
