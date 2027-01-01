"""Every number the site prints, worked out on people the networks never saw.

    python report.py

1. Girths: the outline networks against 3D scans of BodyM's test people.
2. Body fat from a tape: five-fold cross-validation on the CDC's scans.
3. Body fat from a photo. Nobody has published photos together with DXA scans, so the two halves
   are joined by simulation: CDC participants get girths that are wrong in the way step 1 measured.
4. An outside check: 245 men weighed under water (Johnson 1996).

Writes data/errors.json (what the app needs to draw honest intervals) and src/model/report.json.
"""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.model_selection import KFold

import fat
import girths

HERE = Path(__file__).parent
APP = HERE.parent / "src" / "model"
SEXES = ("female", "male")


def hips_help(t):
    """Hips were only taped on people under 60, and they sharpen the estimate for women but not for men."""
    return (t.male == 0) & (t.age < 60)


GIRTHS = ["waist", "hip", "chest", "thigh", "calf", "bicep"]
# A waist people tape themselves against one taped by a helper: 95% limits of agreement of 6.02 cm in 125 adults
# (Reidpath 2013, https://pmc.ncbi.nlm.nih.gov/articles/PMC3853577). src/model/fat.ts uses the same number.
OWN_TAPE = 6.02 / 1.96
rng = np.random.default_rng(0)


def rms(e):
    return float(np.sqrt(np.mean(np.square(e))))


def size_terms(t):
    b = t.weight / (t.height / 100) ** 2
    return np.stack([np.ones(len(t)), t.height / 170, t.weight / 75, (t.weight / 75) ** 2, b / 25, t.height / 170 * t.weight / 75], 1)


# --- 1. girths ------------------------------------------------------------------------------------


def test_girths():
    nets = girths.members()
    rows = []
    for split in ("testA", "testB"):
        outlines, people = girths.load(split)
        found, plain = girths.predict(nets, outlines, people), girths.from_size(nets[0]["base"], people)
        for i, name in enumerate(girths.TARGETS):
            people[f"{name}_photo"], people[f"{name}_size"] = found[:, i], plain[:, i]
        people["split"] = split
        rows.append(people[people.cutF == 0])
    return pd.concat(rows, ignore_index=True)


def girth_report(p):
    out = {}
    for split in ("testA", "testB", "all"):
        q = p if split == "all" else p[p.split == split]
        out[split] = dict(
            people=int(q.subject_id.nunique()),
            photos=len(q),
            size={g: round(float((q[f"{g}_size"] - q[g]).abs().mean()), 2) for g in GIRTHS},
            photo={g: round(float((q[f"{g}_photo"] - q[g]).abs().mean()), 2) for g in GIRTHS},
        )
    return out


def same_size(p):
    """Pairs a scale can't tell apart: one sex, heights within half an inch, weights within 3 pounds,
    but waists at least 3 inches apart on the scanner. How often do the photos put them in the right order?"""
    q = p.drop_duplicates("subject_id")
    a, b = np.triu_indices(len(q), 1)
    gap = lambda c: q[c].values[a] - q[c].values[b]
    k = (gap("male") == 0) & (np.abs(gap("height_cm")) <= 1.27) & (np.abs(gap("weight_kg")) <= 1.36) & (np.abs(gap("waist")) >= 7.62)
    return dict(pairs=int(k.sum()), right=int((gap("waist")[k] * gap("waist_photo")[k] > 0).sum()))


def error_moments(p):
    """Mean square waist and hip error, bias included, with every person counting once."""
    e = np.stack([p[f"{g}_photo"] - p[g] for g in ("waist", "hip")], 1)
    share = 1 / p.groupby("subject_id").subject_id.transform("size").values
    return (e * share[:, None]).T @ e / share.sum()


def photo_noise(p):
    """How much the waist and hip of one person move between two photos of them."""
    e = pd.DataFrame({g: p[f"{g}_photo"] - p[g] for g in ("waist", "hip")}).assign(who=p.subject_id.values)
    e = e[e.groupby("who").waist.transform("size") > 1]
    d = e[["waist", "hip"]] - e.groupby("who")[["waist", "hip"]].transform("mean")
    return d.values.T @ d.values / (len(e) - e.who.nunique())


# --- 2. fat from a tape ---------------------------------------------------------------------------


def one_fold(t, learn, test, male, seeds):
    a = t.iloc[learn]
    nets = [fat.fit(a[a.male == male], s) for s in seeds]
    return male, test[t.male.values[test] == male], nets


def folds(t, seeds=range(3)):
    """Slow (five folds, two sexes, three seeds), so the result is kept. Delete data/folds.pkl to redo it."""
    kept = girths.DATA / "folds.pkl"
    if not kept.exists():
        split = list(KFold(5, shuffle=True, random_state=0).split(t))
        joblib.dump(Parallel(4)(delayed(one_fold)(t, a, b, m, seeds) for a, b in split for m in (0, 1)), kept)
    return joblib.load(kept)


def run_folds(parts, t):
    """Each person's estimate from the networks that never saw them, with the slope on waist and hip."""
    q = t.copy()
    q.loc[~hips_help(q), "hip"] = np.nan
    out = np.full((len(t), 4), np.nan)
    for _, who, nets in parts:
        r = q.iloc[who]
        y, sd = fat.predict(nets, fat.inputs(r))
        slope = [
            (fat.predict(nets, fat.inputs(r.assign(**{g: r[g] + 1})))[0] - fat.predict(nets, fat.inputs(r.assign(**{g: r[g] - 1})))[0]) / 2
            for g in ("waist", "hip")
        ]
        out[who] = np.stack([y, sd, *slope], 1)
    return out


def score(est, t):
    """`miss` is the plain average error. `fair` is what is left after removing each sex's average bias."""
    male = t.male.values == 1
    level = est - t.y.values
    level = level - np.where(male, level[male].mean(), level[~male].mean() if (~male).any() else 0)
    out = {}
    for name, k in (("all", np.ones(len(t), bool)), ("male", male), ("female", ~male)):
        if not k.any():
            continue
        e = (est - t.y.values)[k]
        out[name] = dict(
            n=int(k.sum()), miss=round(float(np.abs(e).mean()), 2), fair=round(float(np.abs(level[k]).mean()), 2), rms=round(rms(e), 2), bias=round(float(e.mean()), 2),
            r=round(float(np.corrcoef(est[k], t.y.values[k])[0, 1]), 3),
            within3=round(float((np.abs(e) <= 3).mean()), 3), within5=round(float((np.abs(e) <= 5).mean()), 3),
        )  # fmt: skip
    return out


def reach(est, t, level=False):
    """Percent of people whose estimate lands within 0.0, 0.1, ... 10.0 points of their scan.

    `level` takes each sex's average bias out first, which is the kindest way to read a formula."""
    e = est - t.y.values
    if level:
        male = t.male.values == 1
        e = e - np.where(male, e[male].mean(), e[~male].mean())
    e = np.sort(np.abs(e))
    return [round(float(v)) for v in 100 * np.searchsorted(e, np.arange(101) / 10 + 1e-9) / len(e)]


# --- 3. fat from a photo --------------------------------------------------------------------------


def through_a_photo(t, moments):
    """Girths as the outline network would have reported them.

    The network shrinks towards what size alone predicts, so its output moves less than the truth.
    With E the error moments and R the spread of true girths at a given size, the output that has
    exactly that error is mu + K (x - mu) + noise, K = I - E R^-1, noise ~ N(0, K E).
    """
    waist, hip = np.zeros(len(t)), np.zeros(len(t))
    for male in (0, 1):
        k = (t.male == male).values
        q = t[k]
        x = q[["waist", "hip"]].values
        terms = np.column_stack([size_terms(q), q.age / 50])
        mu = terms @ np.linalg.lstsq(terms, x, rcond=None)[0]
        spread = np.cov((x - mu).T)
        shrink = np.eye(2) - moments @ np.linalg.inv(spread)
        noise = rng.multivariate_normal([0, 0], (shrink @ moments + (shrink @ moments).T) / 2, len(q))
        seen = mu + (x - mu) @ shrink.T + noise
        waist[k], hip[k] = seen.T
    return waist, hip


def size_says(t):
    """Waist and hips of the average person of this size and age: what the app would have to go on without a photo."""
    out = np.zeros((len(t), 2))
    for male in (0, 1):
        k = (t.male == male).values
        q = t[k]
        x = np.column_stack([size_terms(q), q.age / 50])
        out[k] = x @ np.linalg.lstsq(x, q[["waist", "hip"]].values, rcond=None)[0]
    return out.T


def offsets(p, t):
    """The scanner's waist and hip minus the CDC's tape, for people of the same size."""
    b = pd.read_csv(girths.DATA / "train.csv").drop_duplicates("subject_id")
    b = b[(b.height - b.height_cm - 0.9).abs() < 5]
    b = b.assign(male=(b.gender == "male") * 1, height=b.height_cm, weight=b.weight_kg)
    out = {}
    for male, sex in enumerate(SEXES):
        q = b[b.male == male]
        out[sex] = {}
        for g in ("waist", "hip"):
            s = t[(t.male == male) & (t.age < 60)].dropna(subset=[g])
            s = s[s.weight.between(*np.percentile(q.weight, [1, 99]))]
            fitted = np.linalg.lstsq(size_terms(s), s[g], rcond=None)[0]
            out[sex][g] = round(float((q[g] - size_terms(q) @ fitted).mean()), 2)
    return out


# --- 4. other ways to get the number ----------------------------------------------------------------


def bmi_formula(t):
    """Deurenberg 1991, the formula behind most online calculators."""
    return 1.2 * t.weight / (t.height / 100) ** 2 + 0.23 * t.age - 10.8 * t.male - 5.4


def rfm(t):
    """Relative fat mass, Woolcott 2018: height over waist."""
    return 64 - 20 * t.height / t.waist + 12 * (1 - t.male)


def under_water():
    """Percent fat from body density, for men weighed in air and in water."""
    names = "density age lb inch neck chest waist hip thigh knee ankle bicep forearm wrist fat".split()
    lines = (girths.DATA / "bodyfat.arff").read_text().split("@data")[1].split()
    d = pd.DataFrame([[float(v) for v in r.split(",")] for r in lines], columns=names)
    d["weight"], d["height"] = d.lb * 0.45359237, d.inch * 2.54
    # a few records contradict themselves (a man 75 cm tall, fat that does not follow from density)
    d["y"] = 495 / d.density - 450
    d = d[(d.height > 140) & ((d.y - d.fat).abs() < 1) & (d.y > 1)]
    return d.reset_index(drop=True)


# --- putting it together --------------------------------------------------------------------------

# The six people the front page shows.
SHOWN = [("female", 34, 165, 68), ("male", 41, 178, 93), ("female", 27, 173, 59), ("male", 63, 170, 76), ("female", 52, 160, 85), ("male", 29, 186, 79)]


def typical(t):
    """What the average person of a given sex, age and size was taped and scanned at, as one weighted
    least-squares fit per number. `seen` is the average of the participants closest to each of
    the six people on the front page, for the tests to compare the fit with."""
    terms = lambda q: np.column_stack([size_terms(q), q.age / 50, (q.age / 50) ** 2, 25 * (q.height / 100) ** 2 / q.weight])
    fits = {}
    for male, sex in enumerate(SEXES):
        fits[sex] = {}
        for name, c in (("fat", "y"), ("waist", "waist"), ("hip", "hip")):
            q = t[(t.male == male) & t[c].notna()]
            root = np.sqrt(q.w.values / q.w.mean())
            fits[sex][name] = np.round(np.linalg.lstsq(terms(q) * root[:, None], q[c] * root, rcond=None)[0], 4).tolist()
    seen = []
    for sex, age, h, w in SHOWN:
        q = t[(t.male == SEXES.index(sex)) & t.age.between(age - 7, age + 7) & t.height.between(h - 4, h + 4) & t.weight.between(0.95 * w, 1.05 * w)]
        seen.append(dict(sex=sex, age=age, h=h, w=w, n=len(q), fat=round(float(np.average(q.y, weights=q.w)), 1), waist=round(float(np.average(q.waist, weights=q.w)), 1)))
    return dict(fits=fits, seen=seen)


def bands(t):
    """How body fat is spread across the US, by sex and age, in whole points."""
    edges = [18, 30, 40, 50, 60, 70, 86]
    out = {}
    for male, sex in enumerate(SEXES):
        out[sex] = []
        for lo, hi in zip(edges, edges[1:]):
            recent = (t.cycle >= 2011) if lo < 60 else (t.cycle < 2011)
            q = t[(t.male == male) & (t.age >= lo) & (t.age < hi) & recent]
            h = np.histogram(q.y, np.arange(0, 66), weights=q.w)[0]
            h = np.convolve(h, [0.25, 0.5, 0.25], "same")
            out[sex].append({"from": lo, "to": hi - 1, "n": len(q), "share": [round(float(v), 4) for v in h / h.sum()]})
    return out


def main():
    t = fat.table()
    p = test_girths()
    p.to_pickle(girths.DATA / "test_girths.pkl")
    sound = p[p.sound]
    moments, noise = error_moments(sound), photo_noise(sound)
    off = offsets(p, t)

    parts = folds(t)
    tape = run_folds(parts, t)
    hips = t.hip.notna().values  # the 2017-18 people, taped at both waist and hips
    h = t[hips].reset_index(drop=True)
    print("tape, everyone     ", score(tape[:, 0], t))
    print("tape, with hips    ", score(tape[hips, 0], h))
    for name, f in (("BMI formula", bmi_formula), ("RFM", rfm)):
        print(f"{name:19s}", score(f(h).values, h))

    # the same people again, seen through photos; several draws each so the simulation noise is small
    def look(seen, moments):
        r = run_folds(parts, seen)[hips]
        slope = r[:, 2:]
        total = np.sqrt(r[:, 1] ** 2 + np.einsum("ij,jk,ik->i", slope, moments, slope))
        return r[:, 0], np.abs(r[:, 0] - h.y.values) / total, slope

    # and once more with a waist they taped themselves, averaged with the photo's by how sure each is
    trust = moments[0, 0] / (moments[0, 0] + OWN_TAPE**2)
    left = np.diag([1 - trust, 1]) @ moments @ np.diag([1 - trust, 1]) + np.diag([(trust * OWN_TAPE) ** 2, 0])
    own = np.random.default_rng(1)
    draws, runs, z, both, z_both = 8, [], [], [], []
    for _ in range(draws):
        seen = t.copy()
        seen.loc[hips, "waist"], seen.loc[hips, "hip"] = through_a_photo(h, moments)
        est, far_off, slope = look(seen, moments)
        runs.append(est)
        z.append(far_off)
        seen.loc[hips, "waist"] = (1 - trust) * seen.waist[hips] + trust * (h.waist.values + own.normal(0, OWN_TAPE, len(h)))
        est, far_off, _ = look(seen, left)
        both.append(est)
        z_both.append(far_off)
    scale = float(np.quantile(np.concatenate(z), 2 / 3))
    everyone = pd.concat([h] * draws, ignore_index=True)
    photo, both_score = score(np.concatenate(runs), everyone), score(np.concatenate(both), everyone)
    for s in (*photo.values(), *both_score.values()):
        s["n"] //= draws
    photo["repeat"] = round(float(np.sqrt(np.einsum("ij,jk,ik->i", slope, noise, slope)).mean()), 2)
    print("photo              ", photo, "| 2 in 3 within", round(scale, 3), "sd")

    inside = round(float((np.concatenate(z_both) <= scale).mean()), 3)
    print("photo and own tape ", both_score, "| waist off by", round(float(np.sqrt(left[0, 0])), 2), "cm | inside their range", inside)

    # what the photo adds: the same networks again, told only height, weight, age and sex
    blind = t.copy()
    blind.loc[hips, "waist"], blind.loc[hips, "hip"] = size_says(h)
    size = run_folds(parts, blind)[hips, 0]
    odd = np.abs(h.waist.values - size_says(h)[0])
    far = odd >= np.quantile(odd, 0.8)
    miss = lambda est: round(float(np.abs(est - h.y.values)[far].mean()), 2)
    unusual = dict(n=int(far.sum()), size=miss(size), photo=round(float(np.mean([np.abs(r - h.y.values)[far].mean() for r in runs])), 2), tape=miss(tape[hips, 0]))
    print("no photo           ", score(size, h), "| waists furthest from usual", unusual)

    # muscle: the tenth of each sex with the most of everything but fat for their height
    solid = h.tot_g * (1 - h.y / 100) / 1000 / (h.height / 100) ** 2
    strong = (solid >= solid.groupby(h.male).transform(lambda v: v.quantile(0.9))).values
    muscular = dict(n=int(strong.sum()), bias=round(float(np.mean([(r - h.y.values)[strong].mean() for r in runs])), 2))
    gap = np.nanpercentile(fat.to_cdc(h.y, h.bone) - h.y, [16, 50, 84]).round(1).tolist()
    print("most muscular tenth", muscular, "| the CDC's number is higher by", gap)

    # ancestry: how much higher the networks read for one group than for everyone scanned in those years
    names = {1: "mexican", 2: "hispanic", 3: "white", 4: "black", 6: "asian"}
    groups = {}
    for male, sex in enumerate(SEXES):
        groups[sex] = {}
        recent = ((t.male == male) & (t.cycle >= 2011)).values
        usual = np.average((tape[:, 0] - t.y.values)[recent], weights=t.w.values[recent])
        for code, name in names.items():
            k = recent & (t.RIDRETH3 == code).values
            e = (tape[:, 0] - t.y.values)[k] - usual
            groups[sex][name] = dict(n=int(k.sum()), bias=round(float(e.mean()), 2), se=round(float(e.std() / np.sqrt(k.sum())), 2))
        print(sex, groups[sex])

    full = {m: [] for m in (0, 1)}
    for m, _, nets in parts:
        full[m] += nets
    d = under_water()
    d["male"] = 1
    est = fat.predict(full[1], fat.inputs(d, hip=False))[0]
    water = score(est, d)["male"]
    water_cdc = round(float((fat.to_cdc(est, t[t.male == 1].bone.mean()) - d.y).mean()), 2)
    print("under water", water, "| bias on the CDC's scale", water_cdc)

    pick = rng.choice(len(h), 700, replace=False)
    report = dict(
        people=dict(
            outlines=int(pd.read_csv(girths.DATA / "train.csv").subject_id.nunique()),
            photos=len(pd.read_csv(girths.DATA / "train.csv")),
            scans=len(t), hips=len(h), dropped=int(p[~p.sound].subject_id.nunique()),
        ),  # fmt: skip
        girths=girth_report(sound),
        sameSize=same_size(sound),
        tape=score(tape[hips, 0], h),
        tapeEveryone=score(tape[:, 0], t),
        photo=photo,
        both=both_score,
        size=score(size, h),
        unusual=unusual,
        muscular=muscular,
        cdcGap=gap,
        bmi=score(bmi_formula(h).values, h),
        rfm=score(rfm(h).values, h),
        water=dict(**water, cdcBias=water_cdc),
        reach=dict(
            photo=reach(np.concatenate(runs), everyone), both=reach(np.concatenate(both), everyone), size=reach(size, h),
            rfm=reach(rfm(h).values, h, level=True), bmi=reach(bmi_formula(h).values, h, level=True),
        ),  # fmt: skip
        dots=[[round(float(runs[0][i]), 1), round(float(h.y[i]), 1), int(h.male[i])] for i in pick],
        bands=bands(t),
        typical=typical(t),
    )
    (APP / "report.json").write_text(json.dumps(report, separators=(",", ":")) + "\n")
    errors = dict(
        offset=off,
        moments=np.round(moments, 3).tolist(),
        noise=np.round(noise, 3).tolist(),
        scale=round(scale, 3),
        groups=groups,
        bone={s: round(float(t[t.male == m].bone.mean()), 2) for m, s in enumerate(SEXES)},
    )
    (girths.DATA / "errors.json").write_text(json.dumps(errors, indent=1))
    print(json.dumps({k: report[k] for k in ("people", "girths")}, indent=1))
    print(json.dumps(errors, indent=1))


if __name__ == "__main__":
    main()
