"""The fat network. In: age, height, weight, waist and hip. Out: what a DXA scanner would say, and how sure.

Trained on everyone aged 18 and over that the CDC both measured with a tape and scanned between 1999
and 2018: 25,729 people. One small network per sex; the app averages five of each.

Which scale? Scanner makers disagree, and the CDC publishes its scans with 5% of everyone's lean mass
moved over to fat (Schoeller 2005). Caliper learns the scanner's own reading, without that shift,
because that is what a clinic would hand you, and because it lands closest to underwater weighing
(see report.py). `to_cdc` gives the shifted number, which the app shows next to it.
"""
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from torch import nn

DATA = Path(__file__).parent / "data"
MID = dict(age=40, height=168, weight=80, bmi=28, waist=97, waist_h=0.577, hip=105, hip_h=0.625)
SPREAD = dict(age=16, height=10, weight=20, bmi=6.5, waist=16, waist_h=0.1, hip=13, hip_h=0.085)
LOW, HIGH = -3.2, 3.6
SEEDS = range(5)
torch.set_num_threads(1)


def table():
    """Scanned adults. `y` is the scanner's own body fat percentage."""
    t = pd.read_csv(DATA / "nhanes.csv")
    t["y"] = 100 * (t.fat_g - 0.05 / 0.95 * t.lean_g) / t.tot_g
    t["bone"] = 100 * t.bmc_g / t.tot_g
    return t.dropna(subset=["y", "waist", "height", "weight"]).reset_index(drop=True)


def to_cdc(y, bone):
    return y + 0.05 * (100 - y - bone)


def features(age, height, weight, waist, hip):
    """Nine numbers around zero. Hips were only taped in 2017-18, so the last one says whether we have them."""
    known = np.isfinite(hip)
    hip = np.where(known, hip, MID["hip"])
    raw = dict(
        age=age, height=height, weight=weight, bmi=weight / (height / 100) ** 2,
        waist=waist, waist_h=waist / height, hip=hip, hip_h=hip / height,
    )  # fmt: skip
    x = [np.clip((v - MID[k]) / SPREAD[k], LOW, HIGH) for k, v in raw.items()]
    x[6:] = [np.where(known, v, 0) for v in x[6:]]
    return np.stack([*x, known], 1).astype(np.float32)


def inputs(t, hip=True):
    cols = [t[c].values.astype(float) for c in ("age", "height", "weight", "waist")]
    return features(*cols, t.hip.values.astype(float) if hip else np.full(len(t), np.nan))


class FatNet(nn.Module):
    def __init__(self, width=32):
        super().__init__()
        self.line = nn.Linear(9, 1)
        self.a, self.b, self.out = nn.Linear(9, width), nn.Linear(width, width), nn.Linear(width, 2)
        nn.init.zeros_(self.out.weight)

    def forward(self, x):
        o = self.out(torch.tanh(self.b(torch.tanh(self.a(x)))))
        return self.line(x)[:, 0] + o[:, 0], o[:, 1]


def fit(t, seed=0, epochs=45):
    """`t` holds one sex only."""
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    x = torch.tensor(inputs(t))
    mid, spread = t.y.mean(), t.y.std()
    y = torch.tensor(((t.y.values - mid) / spread).astype(np.float32))
    weight = torch.where(x[:, 8] > 0, 6.0, 1.0)  # the 2,424 people with a hip measurement count for more
    net = FatNet()
    steps = len(t) // 128 * epochs
    opt = torch.optim.AdamW(net.parameters(), 4e-3, weight_decay=1e-2)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, 8e-3, total_steps=steps + 1)
    for _ in range(steps):
        i = torch.from_numpy(rng.integers(0, len(t), 128))
        q = x[i].clone()
        q[(torch.rand(128) < 0.25) & (q[:, 8] > 0), 6:] = 0  # learn to manage without hips too
        q.requires_grad_(True)
        mean, log_var = net(q)
        log_var = log_var.clamp(-4, 2)
        miss = (mean - y[i]) ** 2
        loss = (weight[i] * (miss + 0.25 * (miss.detach() * torch.exp(-log_var) + log_var))).mean()
        # a bigger waist at the same everything else never means less fat
        slope = torch.autograd.grad(mean.sum(), q, create_graph=True)[0]
        per_cm = slope[:, 4] / SPREAD["waist"] + slope[:, 5] / (SPREAD["waist_h"] * 168)
        loss = loss + 20 * torch.relu(0.012 - per_cm).mean()
        opt.zero_grad()
        loss.backward()
        opt.step()
        plan.step()
    net.eval()
    return dict(net=net, mid=mid, spread=spread)


def predict(nets, x):
    """Mean of the members, and the spread of real people around that mean."""
    x = torch.as_tensor(x)
    means, variances = [], []
    with torch.no_grad():
        for n in nets:
            m, v = n["net"](x)
            means.append(m.numpy() * n["spread"] + n["mid"])
            variances.append(np.exp(v.clamp(-4, 2).numpy()) * n["spread"] ** 2)
    return np.mean(means, 0), np.sqrt(np.mean(variances, 0))
