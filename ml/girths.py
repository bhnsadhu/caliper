"""The outline network. In: an outline, height, weight, sex. Out: thirteen girths and lengths in cm.

    python girths.py --seed 0      trains one member (about 12 minutes on an M3)

It learns what an outline adds to what height, weight and sex already say, so its job is small: 550,000
weights are enough, and the app runs it in plain TypeScript. An earlier version also took a side view.
That made girths a little better and body fat no better, so it is one photo now.
"""
import argparse
import copy
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn.functional as F
from torch import nn

DATA = Path(__file__).parent / "data"
DEVICE = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
TARGETS = [
    "waist", "hip", "chest", "thigh", "calf", "bicep", "forearm", "ankle", "wrist",
    "shoulder-breadth", "shoulder-to-crotch", "leg-length", "arm-length",
]  # fmt: skip
CARE = dict(waist=3.0, hip=2.0)  # these two decide the body fat number, so they count for more
CHANNELS = [16, 40, 80, 120, 160]
DROP = 0.35


# --- data -----------------------------------------------------------------------------------------


def load(split: str):
    z = np.load(DATA / f"{split}.npz")
    people = pd.read_csv(DATA / f"{split}.csv")
    people["male"] = (people.gender == "male").astype(float)
    # Scans read about 0.9 cm taller than people say they are. Far from that, someone was mislabelled.
    people["sound"] = (people.height - people.height_cm - 0.9).abs() < 5
    return torch.from_numpy(z["f"].copy()), people


def size_terms(h, w):
    return np.stack([np.ones_like(h), h / 170, w / 75, w / (h / 100) ** 2 / 25, (w / 75) ** 2, (h / 170) * (w / 75)], 1)


def fit_base(people):
    """What height and weight alone say about each target, for women (0) and men (1)."""
    base = {}
    for sex in (0, 1):
        p = people.drop_duplicates("subject_id")
        p = p[p.male == sex]
        x = size_terms(p.height_cm.values, p.weight_kg.values)
        base[sex] = np.linalg.solve(x.T @ x + 1e-3 * np.eye(x.shape[1]), x.T @ p[TARGETS].values)
    return base


def from_size(base, people):
    x = size_terms(people.height_cm.values, people.weight_kg.values)
    return np.where(people.male.values[:, None] > 0.5, x @ base[1], x @ base[0])


# --- network --------------------------------------------------------------------------------------


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        c = [1, *CHANNELS]
        layers = []
        for i in range(5):
            k = 5 if i == 0 else 3
            layers += [nn.Conv2d(c[i], c[i + 1], k, 2, k // 2, bias=False), nn.BatchNorm2d(c[i + 1]), nn.ReLU()]
        self.convs = nn.Sequential(*layers, nn.Conv2d(c[5], 32, 1), nn.ReLU())
        self.shape = nn.Linear(32 * 8 * 7, 128)
        self.size = nn.Linear(4, 32)
        self.mix = nn.Linear(128 + 32, 128)
        self.last = nn.Linear(128, len(TARGETS))
        self.drop = nn.Dropout(DROP)

    def forward(self, outline, size):
        shape = F.relu(self.shape(self.drop(self.convs(outline).flatten(1))))
        both = torch.cat([shape, F.relu(self.size(size))], 1)
        return self.last(self.drop(F.relu(self.mix(both))))


def describe(h, w, male):
    return torch.stack([(h - 170) / 10, (w - 75) / 18, (w / (h / 100) ** 2 - 25.5) / 5, male * 2 - 1], 1)


# --- making training outlines look like other people's phones ----------------------------------------


def warp(x):
    """Tilted, off-centre or too-low cameras, and the mirror image half of the time."""
    n, _, rows, cols = x.shape

    def some(a):
        return (torch.rand(n, 1, 1, device=x.device) * 2 - 1) * a

    aspect = cols / rows
    ys = torch.linspace(-1, 1, rows, device=x.device).view(1, -1, 1).expand(n, rows, cols)
    xs = (torch.linspace(-1, 1, cols, device=x.device) * aspect).view(1, 1, -1).expand(n, rows, cols)
    tilt = some(0.04)
    x1 = xs * torch.cos(tilt) - ys * torch.sin(tilt)
    y1 = xs * torch.sin(tilt) + ys * torch.cos(tilt)
    x1 = x1 * (1 + some(0.012) + some(0.032) * y1) + some(0.024)
    y1 = y1 * (1 + some(0.01)) + some(0.024) * (y1 * y1 - 1) + some(0.01)
    flip = torch.where(torch.rand(n, 1, 1, device=x.device) < 0.5, -1.0, 1.0)
    return F.grid_sample(x, torch.stack([x1 * flip / aspect, y1], -1), align_corners=False, padding_mode="zeros")


def redraw(x, rng):
    """Softer, tighter or looser edges, as another person-finder would draw them."""
    sigma = float(rng.uniform(0.5, 2.6))
    t = torch.arange(-6, 7, device=x.device).float()
    g = torch.exp(-t * t / 2 / sigma**2)
    g = g / g.sum()
    y = F.conv2d(F.conv2d(x, g.view(1, 1, 1, -1), padding=(0, 6)), g.view(1, 1, -1, 1), padding=(6, 0))
    shift = (torch.randn(len(x), 1, 1, 1, device=x.device) * 0.56 / (sigma * 2.507)).clamp(-0.35, 0.35)
    return ((y - 0.5 + shift) * max(1.0, sigma * 2) + 0.5).clamp(0, 1)


# --- using it -------------------------------------------------------------------------------------


def predict(members, outlines, people):
    """Mean over the members, each shown the outline as it is and mirrored."""
    h, w, male = (torch.tensor(people[c].values, dtype=torch.float32) for c in ("height_cm", "weight_kg", "male"))
    size = describe(h, w, male)
    total = 0
    for m in members:
        net = Net().to(DEVICE).eval()
        net.load_state_dict(m["weights"])
        out = []
        with torch.no_grad():
            for i in range(0, len(people), 256):
                x, q = outlines[i : i + 256].to(DEVICE)[:, None].float() / 255, size[i : i + 256].to(DEVICE)
                out.append(((net(x, q) + net(x.flip(3), q)) / 2).cpu())
        total = total + torch.cat(out).numpy() * m["sd"] + from_size(m["base"], people)
    return total / len(members)


def members():
    return [torch.load(p, weights_only=False, map_location="cpu") for p in sorted(DATA.glob("girths-*.pt"))]


# --- training -------------------------------------------------------------------------------------


def train(seed: int, epochs: int, hold_out: int):
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    outlines, people = load("train")
    ids = np.array(sorted(set(people.subject_id)), dtype=object)
    rng.shuffle(ids)
    held = people.subject_id.isin(set(ids[:hold_out])).values
    usable = (people.cutF == 0).values & people.sound.values
    learn, check = np.flatnonzero(~held & usable), np.flatnonzero(held & usable)

    base = fit_base(people[~held])
    truth = people[TARGETS].values
    rest = truth - from_size(base, people)
    sd = rest[learn].std(0)
    target = torch.tensor(rest / sd, dtype=torch.float32)
    # people were photographed between one and a dozen times: nobody should dominate
    share = 1 / np.sqrt(people.groupby("subject_id").subject_id.transform("size").values[learn])
    share /= share.sum()
    h, w, male = (torch.tensor(people[c].values, dtype=torch.float32) for c in ("height_cm", "weight_kg", "male"))
    care = torch.tensor([CARE.get(t, 1.0) for t in TARGETS], device=DEVICE)
    care = care / care.mean()

    net = Net().to(DEVICE)
    smooth = copy.deepcopy(net)
    batch, steps = 64, len(learn) // 64
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=0.05)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=steps * epochs + 1, pct_start=0.15)
    began, done = time.time(), 0
    for epoch in range(epochs):
        net.train()
        total = 0.0
        for _ in range(steps):
            i = torch.from_numpy(rng.choice(learn, batch, p=share))
            x = redraw(warp(outlines[i].to(DEVICE)[:, None].float() / 255), rng)
            # nobody knows their height to the millimetre or weighs the same all day
            size = describe(h[i] + torch.randn(batch) * 0.8, w[i] * (1 + torch.randn(batch) * 0.012), male[i]).to(DEVICE)
            loss = (F.smooth_l1_loss(net(x, size), target[i].to(DEVICE), beta=0.5, reduction="none") * care).mean()
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            plan.step()
            total += loss.item()
            done += 1
            keep = min(0.998, (1 + done) / (10 + done))
            with torch.no_grad():
                for a, b in zip(smooth.state_dict().values(), net.state_dict().values()):
                    a.lerp_(b, 1 - keep) if a.is_floating_point() else a.copy_(b)
        if epoch % 5 == 4 or epoch == epochs - 1:
            line = f"epoch {epoch + 1} loss {total / steps:.4f} {time.time() - began:.0f}s"
            if len(check):
                now = [dict(weights=smooth.state_dict(), base=base, sd=sd)]
                q = people.iloc[check]
                e = np.abs(predict(now, outlines[check], q) - truth[check]).mean(0)
                line += f" | held out: waist {e[0]:.2f} hip {e[1]:.2f} thigh {e[3]:.2f} all {e.mean():.3f} cm"
            print(line, flush=True)
    weights = {k: v.cpu() for k, v in smooth.state_dict().items()}
    torch.save(dict(weights=weights, base=base, sd=sd, seed=seed), DATA / f"girths-{seed}.pt")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--epochs", type=int, default=60)
    p.add_argument("--hold-out", type=int, default=0, help="training subjects to keep back while tuning")
    a = p.parse_args()
    train(a.seed, a.epochs, a.hold_out)
