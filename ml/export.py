"""Packs the trained networks for the browser, with worked examples for the tests to check against.

    python export.py

src/model/measure.bin         outline networks: 4-byte header length, JSON header, half-precision weights
src/model/fat.json            fat networks and the error model that goes with them
src/model/fixtures.json       inputs and the answers Python gives, for src/model/*.test.ts
src/model/example.json        the example on the site: one test person's outlines and scanned girths
data/twins.json               two test people of one size, for scripts/twins.mjs
"""
import json
import struct
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from joblib import Parallel, delayed
from PIL import Image

import fat
import girths
import outlines

ROOT = Path(__file__).parent.parent
SEXES = ("female", "male")
# A test person the networks never saw, picked because the error on them is an ordinary one.
EXAMPLE = ("testA", "a8c3ff8af534723a4c5b8b992dfabc88")
# Two test people of one height and one weight, 9 cm apart at the waist on the scanner.
TWINS = ("testB", ["6778004efaad6f363ea24b0f93b196e9", "219037e52331665aeee34e111cad2423"])


def folded(weights, i):
    """A convolution with its batch normalisation multiplied in."""
    w = weights[f"convs.{3 * i}.weight"]
    if i == 5:
        return w, weights["convs.15.bias"]
    norm = {k: weights[f"convs.{3 * i + 1}.{k}"] for k in ("weight", "bias", "running_mean", "running_var")}
    gain = norm["weight"] / torch.sqrt(norm["running_var"] + 1e-5)
    return w * gain[:, None, None, None], norm["bias"] - norm["running_mean"] * gain


def measure_bin(members):
    tensors, blobs, at = [], [], 0

    def put(name, t):
        nonlocal at
        half = t.detach().numpy().astype("<f2")
        tensors.append(dict(name=name, shape=list(half.shape), at=at))
        blobs.append(half.tobytes())
        at += half.size

    for m, member in enumerate(members):
        w = member["weights"]
        for i in range(6):
            k, b = folded(w, i)
            put(f"{m}.conv{i}.w", k)
            put(f"{m}.conv{i}.b", b)
        for name in ("shape", "size", "mix", "last"):
            put(f"{m}.{name}.w", w[f"{name}.weight"])
            put(f"{m}.{name}.b", w[f"{name}.bias"])
    first = members[0]
    assert all(np.allclose(m["sd"], first["sd"]) for m in members), "members must be trained on the same people"
    head = dict(
        tensors=tensors,
        targets=girths.TARGETS,
        sd=[round(float(v), 5) for v in first["sd"]],
        base={s: np.round(first["base"][i], 5).tolist() for i, s in enumerate(SEXES)},
    )
    text = json.dumps(head, separators=(",", ":")).encode()
    text += b" " * (-(4 + len(text)) % 4)
    (ROOT / "src" / "model" / "measure.bin").write_bytes(struct.pack("<I", len(text)) + text + b"".join(blobs))


def outline_examples(members):
    """Real test outlines, run-length coded, with the girths the full-precision networks give."""
    outlines_, people = girths.load("testA")
    good = people[(people.cutF == 0) & people.sound].drop_duplicates("subject_id")
    picks = pd.concat([good[good.male == 1].iloc[[0, 7]], good[good.male == 0].iloc[[0, 7]]]).index.values
    rows = []
    for i in picks:
        p = people.iloc[[i]]
        girth = girths.predict(members, outlines_[[i]], p)[0]
        rows.append(dict(
            sex=SEXES[int(p.male.iloc[0])], h=float(p.height_cm.iloc[0]), w=float(p.weight_kg.iloc[0]),
            outline=pack(outlines_[i].numpy()), girths={t: round(float(x), 3) for t, x in zip(girths.TARGETS, girth)},
        ))  # fmt: skip
    return rows


def pack(a):
    """Byte values as [value, run length] pairs."""
    flat = a.reshape(-1)
    edges = np.flatnonzero(np.diff(flat)) + 1
    starts = np.r_[0, edges]
    runs = np.diff(np.r_[starts, len(flat)])
    return [int(v) for pair in zip(flat[starts], runs) for v in pair]


def pictures(members):
    """Two raw outlines as BodyM ships them, where `align` puts them, and the girths that come out."""
    rows = []
    for split, photo in (EXAMPLE, (TWINS[0], TWINS[1][0])):
        raw = outlines.read(girths.DATA / "bodym" / split / "mask" / f"{photo}.png")
        people = pd.read_csv(girths.DATA / f"{split}.csv")
        p = people[people.photo_id == photo].assign(male=lambda q: (q.gender == "male") * 1.0)
        aligned = outlines.align(raw, outlines.FRONT_W)[0]
        girth = girths.predict(members, torch.from_numpy(aligned.copy())[None], p)[0]
        rows.append(dict(
            wide=raw.shape[1], tall=raw.shape[0], picture=pack(raw.astype(np.uint8)), outline=pack(aligned),
            sex=p.gender.iloc[0], h=float(p.height_cm.iloc[0]), w=float(p.weight_kg.iloc[0]),
            girths={t: round(float(x), 3) for t, x in zip(girths.TARGETS, girth)},
        ))  # fmt: skip
    return rows


def fat_json():
    t = fat.table()
    jobs = [(m, s) for m in (0, 1) for s in fat.SEEDS]
    nets = Parallel(4)(delayed(fat.fit)(t[t.male == m], s) for m, s in jobs)
    by_sex = {s: [n for (m, _), n in zip(jobs, nets) if m == i] for i, s in enumerate(SEXES)}

    def flat(n):
        net = n["net"]
        layers = [net.line, net.a, net.b, net.out]
        # fold the target's centre and spread into the last layer
        return dict(
            mid=round(float(n["mid"]), 5), spread=round(float(n["spread"]), 5),
            **{k: [float(f"{v:.5g}") for v in p.detach().numpy().reshape(-1)]
               for name, layer in zip(("line", "a", "b", "out"), layers) for k, p in ((name + "W", layer.weight), (name + "B", layer.bias))},
        )  # fmt: skip

    model = dict(
        mid=fat.MID, spread=fat.SPREAD, low=fat.LOW, high=fat.HIGH,
        nets={s: [flat(n) for n in by_sex[s]] for s in SEXES},
        errors=json.loads((girths.DATA / "errors.json").read_text()),
    )  # fmt: skip
    (ROOT / "src" / "model" / "fat.json").write_text(json.dumps(model, separators=(",", ":")) + "\n")
    rows = []
    for m, s in enumerate(SEXES):
        q = t[(t.male == m) & t.hip.notna()].iloc[[3, 200, 700]]
        for hip in (True, False):
            y, sd = fat.predict(by_sex[s], fat.inputs(q, hip))
            for (_, r), a, b in zip(q.iterrows(), y, sd):
                rows.append(dict(sex=s, age=r.age, h=r.height, w=r.weight, waist=r.waist, hip=r.hip if hip else None, fat=round(float(a), 3), sd=round(float(b), 3)))
    return rows


def example():
    split, photo = EXAMPLE
    people = pd.read_csv(girths.DATA / f"{split}.csv").set_index("photo_id")
    p = people.loc[photo]
    folder = ROOT / "public" / "example"
    folder.mkdir(exist_ok=True)
    a = outlines.read(girths.DATA / "bodym" / split / "mask" / f"{photo}.png")
    ys, xs, room = np.flatnonzero(a.any(1)), np.flatnonzero(a.any(0)), 24
    a = np.pad(a, room)[ys[0] : ys[-1] + 1 + 2 * room, xs[0] : xs[-1] + 1 + 2 * room]
    Image.fromarray(a).save(folder / "outline.png", optimize=True)
    out = dict(
        image="/example/outline.png", sex=p.gender, h=float(p.height_cm), w=float(p.weight_kg),
        age=35,  # not recorded
        scanned={g: round(float(p[g]), 1) for g in ("chest", "waist", "hip", "thigh", "calf", "bicep")},
    )  # fmt: skip
    (ROOT / "src" / "model" / "example.json").write_text(json.dumps(out, indent=2) + "\n")


def twins(members):
    """What the networks read off each of the two, not what the scanner said."""
    split, photos = TWINS
    outlines_, people = girths.load(split)
    rows = []
    for photo in photos:
        p = people[people.photo_id == photo]
        girth = dict(zip(girths.TARGETS, girths.predict(members, outlines_[p.index.values], p)[0]))
        rows.append(dict(
            sex=p.gender.iloc[0], h=float(p.height_cm.iloc[0]), w=float(p.weight_kg.iloc[0]),
            girths={g: round(float(girth[g]), 1) for g in ("chest", "waist", "hip", "thigh", "calf", "bicep")},
            outline=pack(outlines_[p.index[0]].numpy()),
        ))  # fmt: skip
    (girths.DATA / "twins.json").write_text(json.dumps(rows, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    example()
    members = girths.members()
    measure_bin(members)
    twins(members)
    examples = dict(pictures=pictures(members), outlines=outline_examples(members), fat=fat_json())
    (ROOT / "src" / "model" / "fixtures.json").write_text(json.dumps(examples, separators=(",", ":")) + "\n")
    for f in ("src/model/measure.bin", "src/model/fat.json", "src/model/fixtures.json"):
        print(f, round((ROOT / f).stat().st_size / 1e3), "kB")
