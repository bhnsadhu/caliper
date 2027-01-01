"""Downloads the public data Caliper learns from into ml/data (about 350 MB, 10 minutes).

    python fetch.py

BodyM    Outlines and 3D-scanned girths of 2,505 people. CC BY-NC 4.0, Amazon.
         https://registry.opendata.aws/bodym/
NHANES   Tape measurements and DXA scans of US residents, 1999 to 2018. Public domain, CDC.
         https://wwwn.cdc.gov/nchs/nhanes/
Johnson  252 men weighed under water. Free for non-commercial use, A. Garth Fisher.
         https://jse.amstat.org/v4n1/datasets.johnson.html
"""
import io
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

DATA = Path(__file__).parent / "data"
BODYM = "https://amazon-bodym.s3.amazonaws.com"
CDC = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public"
JOHNSON = "https://openml.org/data/v1/download/52738/bodyfat.arff"
# cycle: DXA file, suffix of the other files
CYCLES = {
    1999: ("dxx", ""), 2001: ("dxx_b", "_B"), 2003: ("dxx_c", "_C"), 2005: ("DXX_D", "_D"),
    2011: ("DXX_G", "_G"), 2013: ("DXX_H", "_H"), 2015: ("DXX_I", "_I"), 2017: ("DXX_J", "_J"),
}  # fmt: skip
SCAN = dict(DXDTOFAT="fat_g", DXDTOLE="lean_g", DXDTOTOT="tot_g", DXDTOBMC="bmc_g")
TAPE = dict(BMXWT="weight", BMXHT="height", BMXWAIST="waist", BMXHIP="hip")
WHO = dict(RIAGENDR="sex", RIDAGEYR="age", WTMEC2YR="w", RIDRETH3="RIDRETH3")


def get(url: str) -> bytes:
    for attempt in range(4):
        try:
            return urllib.request.urlopen(url, timeout=120).read()
        except OSError:
            if attempt == 3:
                raise


def save(job):
    url, path = job
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(get(url))


def bodym():
    jobs = []
    for split in ("train", "testA", "testB"):
        here = DATA / "bodym" / split
        for name in ("subject_to_photo_map.csv", "measurements.csv", "hwg_metadata.csv"):
            save((f"{BODYM}/{split}/{name}", here / name))
        for photo in pd.read_csv(here / "subject_to_photo_map.csv").photo_id:
            for view in ("mask", "mask_left"):
                jobs.append((f"{BODYM}/{split}/{view}/{photo}.png", here / view / f"{photo}.png"))
    with ThreadPoolExecutor(32) as pool:
        list(pool.map(save, jobs))
    print("BodyM:", len(jobs), "outlines")


def xpt(year: int, name: str, columns) -> pd.DataFrame:
    parts = []
    for part in pd.read_sas(io.BytesIO(get(f"{CDC}/{year}/DataFiles/{name}.xpt")), format="xport", chunksize=20000):
        part.columns = part.columns.str.upper()
        parts.append(part[[c for c in columns if c in part]])
    return pd.concat(parts)


def nhanes():
    cycles = []
    for year, (dxa, suffix) in CYCLES.items():
        scan = xpt(year, dxa, ["SEQN", "DXAEXSTS", *SCAN])
        scan = scan[scan.DXAEXSTS == 1]
        # Early cycles hold five copies of each person, with gaps filled in by guesses that differ
        # between copies. Identical copies mean the scan is real.
        spread = scan.groupby("SEQN").DXDTOFAT.agg(lambda v: v.max() - v.min())
        scan = scan[scan.SEQN.isin(spread[spread < 1e-6].index)].drop_duplicates("SEQN").dropna(subset=["DXDTOFAT"])
        tape = xpt(year, f"BMX{suffix}", ["SEQN", *TAPE])
        who = xpt(year, f"DEMO{suffix}", ["SEQN", *WHO])
        t = scan.merge(tape, on="SEQN").merge(who, on="SEQN").assign(cycle=year)
        cycles.append(t[t.RIDAGEYR >= 18])
        print("NHANES", year, len(cycles[-1]), "scanned adults")
    t = pd.concat(cycles).rename(columns={**SCAN, **TAPE, **WHO}).dropna(subset=["height", "weight", "waist"])
    t["male"] = (t.sex == 1).astype(int)
    for c in ("hip", "RIDRETH3"):
        t[c] = t[c].astype(float) if c in t else np.nan
    t.drop(columns=["DXAEXSTS", "sex"]).to_csv(DATA / "nhanes.csv", index=False)
    print("NHANES:", len(t), "adults in all")


if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    save((JOHNSON, DATA / "bodyfat.arff"))
    nhanes()
    bodym()
