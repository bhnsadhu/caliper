"""The average body at any height and weight, as rings, for the figure on the site.

    python body.py

Cuts every training outline into 96 slices, splits each slice into torso, arms and legs, and fits
each slice's width and depth to height and weight. Writes src/body/mannequin.json.
"""
import json
from pathlib import Path

import numpy as np
from joblib import Parallel, delayed
from scipy.ndimage import gaussian_filter1d

import girths

ROWS = 96
SPAN = 248
TORSO, ARM_L, ARM_R, LEG_L, LEG_R = range(5)
OUT = Path(__file__).parent.parent / "src" / "body" / "mannequin.json"


def runs(row):
    """Stretches of body along one row. Half-covered edge pixels count as half."""
    on = np.r_[0, (row > 127).astype(int), 0]
    step = np.diff(on)
    out = []
    for a, z in zip(np.flatnonzero(step == 1), np.flatnonzero(step == -1)):
        lo = a - (row[a - 1] / 255 if a > 0 else 0) + (1 - row[a] / 255)
        hi = z + (row[z] / 255 if z < len(row) else 0) - (1 - row[z - 1] / 255)
        if hi - lo > 1.2:
            out.append((lo, hi))
    return out


def middle(mask):
    trunk = mask[20:110].sum(0)
    return (trunk * np.arange(mask.shape[1])).sum() / trunk.sum() + 0.5


def slice_front(mask):
    """Centre and half width of each part in each slice, in body heights."""
    mask = mask.astype(np.float32)
    c, out = middle(mask), np.full((ROWS, 5, 2), np.nan)
    for i in range(ROWS):
        y = 4 + (i + 0.5) / ROWS * SPAN
        found = runs(mask[int(y)])

        def put(part, r):
            out[i, part] = ((r[0] + r[1]) / 2 - c) / SPAN, (r[1] - r[0]) / 2 / SPAN

        over = [r for r in found if r[0] - 1 <= c <= r[1] + 1]
        if y < 4 + 0.5 * SPAN or (len(over) == 1 and i < ROWS * 0.62 and (over[0][1] - over[0][0]) / SPAN > 0.13):
            if not over:
                continue
            put(TORSO, over[0])
            left = [r for r in found if r[1] < over[0][0]]
            right = [r for r in found if r[0] > over[0][1]]
        else:
            left = sorted([r for r in found if sum(r) / 2 < c], key=lambda r: -r[1])
            right = sorted([r for r in found if sum(r) / 2 >= c], key=lambda r: r[0])
            if left:
                put(LEG_L, left.pop(0))
            if right:
                put(LEG_R, right.pop(0))
        for part, side in ((ARM_L, left), (ARM_R, right)):
            if side:
                put(part, max(side, key=lambda r: r[1] - r[0]))
    return out


def slice_side(mask):
    mask = mask.astype(np.float32)
    c, out = middle(mask), np.full((ROWS, 2), np.nan)
    for i in range(ROWS):
        found = runs(mask[int(4 + (i + 0.5) / ROWS * SPAN)])
        if found:
            r = max(found, key=lambda r: r[1] - r[0])
            out[i] = ((r[0] + r[1]) / 2 - c) / SPAN, (r[1] - r[0]) / 2 / SPAN
    return out


def terms(h, w):
    return np.stack([np.ones_like(h), h / 170, w / 75, (w / 75) ** 2, w / (h / 100) ** 2 / 25, h / 170 * w / 75], 1)


def fit_rows(y, x, blur=1.0):
    """One robust fit per slice, then smoothed from slice to slice. Rows few people have stay empty."""
    c = np.full((ROWS, 6), np.nan)
    for r in range(ROWS):
        ok = np.isfinite(y[:, r])
        if ok.mean() < 0.5:
            continue
        a, b, weight = x[ok], y[ok, r], np.ones(ok.sum())
        for _ in range(4):
            aw = (a * weight[:, None]).T
            c[r] = np.linalg.solve(aw @ a + 0.02 * np.eye(6), aw @ b)
            e = np.abs(b - a @ c[r])
            weight = 1 / np.maximum(e / (1.5 * np.median(e) + 1e-6), 1)
    return soften(c, blur)


def soften(v, blur):
    v = v.copy()
    ok = np.isfinite(v if v.ndim == 1 else v[:, 0])
    v[ok] = gaussian_filter1d(v[ok], blur, axis=0, mode="nearest")
    return v


def plain(v):
    return [None if not np.isfinite(np.atleast_1d(r)[0]) else np.round(r, 4).tolist() for r in v]


if __name__ == "__main__":
    _, people = girths.load("train")
    masks = np.load(girths.DATA / "train.npz")
    front, side = masks["f"], masks["s"]
    jobs = np.array_split(np.arange(len(front)), 48)
    fs = np.concatenate(Parallel(4)(delayed(lambda a: np.stack([slice_front(m) for m in a]))(front[j]) for j in jobs))
    ss = np.concatenate(Parallel(4)(delayed(lambda a: np.stack([slice_side(m) for m in a]))(side[j]) for j in jobs))
    whole = ((people.cutF == 0) & people.sound).values
    out = dict(rows=ROWS)
    for sex, male in (("male", 1), ("female", 0)):
        k = whole & (people.male == male).values
        ks = k & (people.cutS == 0).values
        x = terms(people.height_cm.values, people.weight_kg.values)
        arm, leg = np.nanmean(fs[:, :, 1:3, 1], 2), np.nanmean(fs[:, :, 3:5, 1], 2)
        arm_x, leg_x = (fs[:, :, ARM_R, 0] - fs[:, :, ARM_L, 0]) / 2, (fs[:, :, LEG_R, 0] - fs[:, :, LEG_L, 0]) / 2
        # where arms and legs go: people who stood neatly, arms out and feet apart
        lean = np.abs(fs[:, 48, ARM_R, 0] + fs[:, 48, ARM_L, 0]) + np.abs(fs[:, 80, LEG_L, 0] + fs[:, 80, LEG_R, 0])
        neat = k & (np.abs(arm_x[:, 48] - 0.19) < 0.02) & (np.abs(leg_x[:, 80] - 0.072) < 0.015) & (lean < 0.03)

        def place(v):
            return soften(np.where(np.isfinite(v[neat]).mean(0) > 0.5, np.nanmedian(v[neat], 0), np.nan), 1.2)

        out[sex] = dict(
            ref=dict(h=round(people.height_cm[neat].mean(), 1), w=round(people.weight_kg[neat].mean(), 1)),
            torso=plain(fit_rows(fs[k][:, :, TORSO, 1], x[k])),
            arm=plain(fit_rows(arm[k], x[k])),
            leg=plain(fit_rows(leg[k], x[k])),
            depth=plain(fit_rows(ss[ks][:, :, 1], x[ks])),
            cz=plain(fit_rows(ss[ks][:, :, 0], x[ks], 1.5)),
            armx=plain(place(arm_x)),
            legx=plain(place(leg_x)),
        )
    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(OUT.name, round(OUT.stat().st_size / 1e3), "kB")
