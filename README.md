# Caliper

**Your body fat percentage from one photo, with an honest error bar, and the photo never leaves your phone.**

**[Try it → caliper.bhanusadhu.com](https://caliper.bhanusadhu.com)** (free, no sign-up, with an example if you'd rather not start with yourself)

![Caliper in dark mode. Rulers set height, weight and age, a line cuts an example outline into slices while measurements appear, and the answer reads 18.6% with a range of 15 to 23. Then a steel caliper on the home page is dragged open to show how many people land within 3 and then 5 points of a scan.](docs/screenshots/demo.gif)

## The problem

Anyone who is cutting, bulking or just back in the gym asks the same thing after a month: was that fat or muscle? A bathroom scale can't say. A DXA scan can, but it takes an appointment at a clinic. Skinfold calipers need a trained hand, BMI gives two differently built people the same answer, and most photo apps hand back one bare number with nothing behind it.

**The goal: an answer in about half a minute that also says how wrong it could be.**

## How it works

1. **Set your size.** Drag three rulers to your height, weight and age. The networks download in the meantime, once.
2. **Take one photo.** Lean the phone on something and step back. It talks you into place ("Step back. I can't see your feet."), counts down from three and shoots. An old photo works too.
3. **Watch it measure.** Your outline is cut into 96 slices and turned into 13 measurements. In the demo it reads a 34.5 in waist on a volunteer the 3D scanner put at 34.1.
4. **Read the number and its range.** 18.6%, most likely between 15 and 23, drawn over how US men of that age are spread.
5. **Sharpen it or send it.** A tape measure or a real scan narrows the range. Friends can get a link that shows your rings and makes them guess first.

![Three phone screens. The first shows how to stand for the photo. The second compares two men of the same height and weight whose waists differ by almost 4 inches, at 18% and 24% body fat. The third shows a result of 18.6% above a chart.](docs/screenshots/phones.png)

## Product decisions

| Decision | Trade-off |
| --- | --- |
| **Nothing is uploaded.** Every step runs in the browser. | 27 MB to download once, and no photos to learn from later. Nobody should have to trust a server with a picture of themselves in their underwear. |
| **Always a range, and the average miss is on the front page.** | "15 to 23" is a harder sell than a bare 18.6%. It is also true: two people in three land inside their range. |
| **One front photo, no side view.** | Both were built. The side view took the waist error from 1.84 to 1.66 cm on one test set, did nothing on the other, and left body fat at 2.95 points either way. Not worth a second pose. |
| **A typed waist is averaged with the photo, not trusted over it.** | "Your tape wins" feels better. But a waist people tape themselves is off by [about 2.5 cm](https://pmc.ncbi.nlm.nih.gov/articles/PMC3853577) on average, and the photo's by 2.0. Together they beat either one: 2.82 points, against 2.90 and 2.95. |
| **The clinic's scale first, the CDC's second.** | It reads about 3.4 points below the CDC tables some people compare with, so both numbers are shown and explained. |
| **No body is graded.** No "ideal" zone, no goal, no streak. | It gives up the usual hooks. What people pass around is a guessing game with their rings, never the photo. |

## Architecture

```mermaid
flowchart TD
  subgraph learn["Trained once"]
    direction LR
    bodym["BodyM<br/>6,134 outlines"] --> cnn["3 outline<br/>networks"]
    nhanes["CDC scans<br/>25,729 adults"] --> fat["10 fat<br/>networks"]
    cnn ~~~ nhanes
  end
  subgraph host["Static files"]
    direction LR
    files["Vercel<br/>no backend"]
  end
  subgraph device["Your browser"]
    direction LR
    photo["Photo<br/>or camera"] --> outline["Outline<br/>MediaPipe"] --> girths["13 girths<br/>TypeScript"] --> number["Body fat<br/>and its range"]
  end
  subgraph leaves["What can leave"]
    direction LR
    link["A guess link<br/>if you send it"]
  end
  learn --> host --> device --> leaves
```

BodyM pairs each outline with 3D-scanned girths, and the CDC taped the same adults it scanned. There is no backend, database, account or analytics. The vision work runs in a [Web Worker](src/vision/worker.ts), and a strict [Content-Security-Policy](vercel.json) means the page can't connect to any host but its own. Guess links keep the body and the number after the `#`, which browsers don't send to servers.

## Hard problems

### Nobody has published photos next to DXA scans

So Caliper is two halves that meet at the waist and hips: outline to girths, learned from BodyM, then girths to fat, learned from the CDC. The hard part is testing the join. The outline networks play it safe: the further a waist is from usual for someone's size, the more they pull it back (correlation −0.72 over 466 test people).

Plain random error misses that, and flatters exactly the people a photo is for. So [`through_a_photo`](ml/report.py) gives each CDC participant girths that are wrong in the way the networks are wrong. For the fifth with the most unusual waists, the expected miss went from a flattering **2.99** points to an honest **3.29**.

### One scan, two official numbers

The CDC found that its scanners read fat low and [moved 5% of everyone's lean mass over to fat](https://pubmed.ncbi.nlm.nih.gov/15883424/). A clinic's printout doesn't do that, so training on the published tables would give a number no clinic would.

[Caliper undoes the shift](ml/fat.py), then checks itself against something that isn't a scanner: 245 men weighed under water. Reading high by **5.5** points became reading high by **1.7**.

### The browser has to repeat the training code

The outline networks have 550,000 weights each and run in [plain TypeScript](src/model/net.ts), with no ML runtime to ship. That only works if a photo is lined up just as Python lined up the training outlines, so [silhouette.ts](src/vision/silhouette.ts) repeats Pillow's box filter. Tests follow raw outlines all the way to centimetres, and every measurement lands within **0.08 cm** of Python's.

MediaPipe brought its own surprise: it aborts on pictures whose width isn't a multiple of 4. Each one is now [redrawn first](src/vision/worker.ts), and the browser test uploads a 1001 × 1501 photo to keep it that way.

### A first screen that is a drawing

Early builds stayed blank until the JavaScript had arrived and run. The [headline, buttons and wordmark](src/ui/First.tsx) are now written into the HTML [at build time](vite.config.ts). On slow 4G with a processor slowed four times, first paint went from **2.5 s to 0.8 s** and the largest from **2.5 s to 1.6 s**.

## Results

How far each method lands from a DXA scan, on the same 2,424 adults, each scored by networks that never saw them:

| Method | Average miss | Within 3 points | Within 5 points |
| --- | --- | --- | --- |
| Caliper, photo and your own tape | 2.82 points | 61% | 85% |
| **Caliper, from one photo** | **2.95 points** | **59%** | **83%** |
| Height and waist formula (RFM), at its best * | 2.97 points | 59% | 81% |
| Caliper, without the photo | 3.18 points | 55% | 80% |
| BMI formula, at its best * | 4.53 points | 43% | 62% |

\* Its usual bias on this scanner removed first, and for RFM a waist taped by the CDC's own staff. As published they miss by 5.19 and 5.05.

- **The photo earns its place on unusual builds.** Most people are built like others their size, so for them height and weight nearly do the job. For the fifth whose waists are furthest from usual, the photo cuts the average miss from **4.03 to 3.29** points.
- **It sees what a scale can't.** The test set holds 75 pairs of people of the same sex, height and weight whose waists are at least 3 inches apart. The photos put **70 of 75** in the right order.
- **The outline half, on 466 people it had never seen:** waists are off by **2.0 cm** on average (3.2 from size alone), hips by 1.4 (2.1), thighs by 1.2 (1.5). Nineteen more people were left out because their records disagree about their height.
- **460 unit tests.** They hold the networks to the training code, check that a wider waist never means less fat, and draw the average body at 364 sizes to catch a detached arm or a missing slice.
- **43 checks in a real browser** with a pretend camera, passing on the live site in Chrome and in Safari's engine. They fail if any request goes to another host, if anything is requested once offline, if the camera stays on, or if the example's waist is more than 3 cm from the scanner's.
- **0 accessibility violations** from axe on all five screens, light and dark. Lighthouse on mobile: **100** accessibility, **100** best practices, **100** SEO.

**Not measured yet:** the whole chain on one real person. Each half was tested on real people, but the photo rows above join them by simulation. And the camera has only seen a pretend person on a laptop, not a real one on a phone.

## How it was built

1. **Data before design.** Checked what public data could support, found the gap between photos and scans, and trained both halves before drawing a screen.
2. **A working app, and one pose less.** Rulers, photo, rings and result came together, with both models rewritten in TypeScript. The side view was finished, measured and deleted.
3. **Tested like a stranger's phone.** Pretend camera, airplane mode, odd sizes, photos saved on their side, Safari's engine, and every screen through axe.
4. **A real caliper.** The accuracy chart became a [museum's steel caliper](CREDITS.md) whose jaws you drag to the miss you would accept.
5. **Retrained, and a headline fell.** With the final networks, one of the two men in "Same height, same weight" read 104 cm instead of the scanner's 112. The comparison now shows what the app itself reads.
6. **Checked the flattering parts.** Ran everyone again without the photo and put that bar on the site. Then looked up how well people tape themselves, which ended a typed waist's right to overrule the photo.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, 2D canvas for the figure |
| Vision, in the browser | MediaPipe Pose Landmarker for the outline, then three small convolutional networks in TypeScript |
| Training | PyTorch, NumPy, pandas, scikit-learn |
| Data | [BodyM](https://registry.opendata.aws/bodym/) (Amazon), [NHANES](https://wwwn.cdc.gov/nchs/nhanes/) (CDC), [Johnson 1996](https://jse.amstat.org/v4n1/datasets.johnson.html) |
| Testing | Vitest, Playwright, axe-core |
| Hosting | Vercel's free tier, static files only, AI crawlers blocked |

## Run it locally

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # 460 unit tests
npm run test:e2e     # builds, then walks the app in your own Chrome

# Optional: train it yourself, from about 350 MB of public data
cd ml && python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python fetch.py                                     # download the data
python outlines.py                                  # line the outlines up
for s in 0 1 2; do python girths.py --seed $s; done # about 12 minutes each on an M3
python body.py && python report.py                  # the figure, and every number on the site
python export.py                                    # pack the networks for the browser
```

There are no keys or environment variables. Every push to `main` deploys.

## Project structure

```
ml/               training, one script per step; report.py works out the published numbers
src/vision/       photo to outline: person finder, stance checks, lining up
src/model/        outline to girths to body fat, the packed networks, report.json
src/body/         the ring figure: average body, traced body, drawing
src/ui/           screens, rulers and the caliper
src/lib/          units, saved readings, guess links, posters and clips
scripts/e2e.mjs   the browser walk-through
vercel.json       security headers and caching
```

## What's next

Known limits:

- **Muscle looks like fat to an outline.** The most muscular tenth reads 1.8 points high on average. Entering one real scan lines later photos up with it.
- **Loose clothes get measured as you.** The app says so, but it can't tell.
- **Adults only,** not during pregnancy, and with both arms and legs in view. Nobody else was in the scans.
- **Non-commercial.** BodyM's license covers everything learned from it.

Then, in this order:

1. **One photo and one DXA scan on the same day, from 30 or more people.** It would replace the simulated join with a real number, which is the biggest open question here.
2. **One person, five phones.** Measure how far lens, height and distance move the reading. Between repeated test photos it moves about 0.9 points.
3. **Two numbers back, if people agree.** Anyone who enters a real scan could send just the scan and the estimate, never the photo.

[Credits and licenses](CREDITS.md) · [Product brief](PRODUCT.md) · [Code license (MIT)](LICENSE) · Not a medical device
