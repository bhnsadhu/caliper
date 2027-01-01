"""Turns the raw BodyM masks into aligned outlines: head to feet always fills rows 4 to 252 of 256.

    python outlines.py

Writes data/{train,testA,testB}.npz (outlines) and .csv (who they belong to). The app lines photos up
with the same arithmetic in src/vision/silhouette.ts, and a test checks that the two agree.
"""
from multiprocessing import Pool
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

DATA = Path(__file__).parent / "data"
ROWS, PAD, FRONT_W, SIDE_W = 256, 4, 224, 128
SPLITS = ("train", "testA", "testB")


def align(mask: np.ndarray, width: int):
    """Returns (outline, cut off at 1 = top / 2 = bottom / 3 = both, height in pixels), or None."""
    rows = np.flatnonzero(mask.sum(1) >= 3)
    if len(rows) < 50:
        return None
    top, bottom = rows[0], rows[-1] + 1
    tall = bottom - top
    cut = (top <= 1) * 1 + (bottom >= mask.shape[0] - 1) * 2
    scale = (ROWS - 2 * PAD) / tall
    # centre on the upper body: legs and arms move, the trunk does not
    trunk = mask[top + int(0.15 * tall) : top + int(0.5 * tall)].sum(0)
    centre = (trunk * np.arange(mask.shape[1])).sum() / max(trunk.sum(), 1) + 0.5
    x0, y0 = centre - width / 2 / scale, top - PAD / scale
    room = 400  # so the crop may hang over the edge of the picture
    box = tuple(v + room for v in (x0, y0, x0 + width / scale, y0 + ROWS / scale))
    image = Image.fromarray(np.pad(mask, room).astype(np.uint8) * 255)
    return np.asarray(image.resize((width, ROWS), Image.BOX, box=box)), cut, tall


def read(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("L")) > 127


def pair(job):
    folder, photo = job
    front = align(read(folder / "mask" / f"{photo}.png"), FRONT_W)
    side = align(read(folder / "mask_left" / f"{photo}.png"), SIDE_W)
    return front and side and (*front, *side)


if __name__ == "__main__":
    for split in SPLITS:
        folder = DATA / "bodym" / split
        photos = pd.read_csv(folder / "subject_to_photo_map.csv")
        with Pool() as pool:
            found = pool.map(pair, [(folder, p) for p in photos.photo_id], chunksize=32)
        keep = [i for i, f in enumerate(found) if f]
        found = [found[i] for i in keep]
        people = photos.iloc[keep].reset_index(drop=True)
        for table in ("measurements.csv", "hwg_metadata.csv"):
            people = people.merge(pd.read_csv(folder / table), on="subject_id", how="left", validate="many_to_one")
        people["cutF"], people["cutS"] = [f[1] for f in found], [f[4] for f in found]
        np.savez_compressed(DATA / f"{split}.npz", f=np.stack([f[0] for f in found]), s=np.stack([f[3] for f in found]))
        people.to_csv(DATA / f"{split}.csv", index=False)
        print(split, len(people), "photo pairs of", people.subject_id.nunique(), "people")
