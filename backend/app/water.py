"""Water-bowl scale analysis (pure Python, no I/O, unit-tested in tests/test_water.py).

Input: weight readings (ts in epoch ms, grams) of ONE scale, sorted by time.
Output: stable levels, events and a 24 h summary.

Rules (deliberately simple and explainable):
  1. Smooth with a running median of 5 to drop single-sample spikes.
  2. Group consecutive points that stay within NOISE_G of the group median: a group of
     at least MIN_POINTS points is a stable level ("plateau"). Points between plateaus
     are transitions (lifting the bowl, pouring water) and are never counted.
  3. A plateau under ABSENT_MAX_G means the bowl is off the scale. Removing the bowl and
     putting it back is not a drop: the level after is compared to the level before
     only to detect a refill; a lower level after a removal is reported as "uncertain"
     and is not added to the total.
  4. Between present plateaus, each level is compared to a reference level (the last
     counted one), so slow sips that are each under the noise threshold still add up.
     |delta| < NOISE_G -> ignored as noise; delta <= -NOISE_G -> drop; delta >= +NOISE_G -> refill.

The result describes the bowl only. It does NOT say how much an animal drank: water can be
spilled, evaporate or be shared by several animals. No medical threshold is applied here.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from statistics import median
from typing import Any

NOISE_G = 10.0      # changes smaller than this are measurement noise
MIN_POINTS = 3      # consecutive stable points needed for a level
ABSENT_MAX_G = 30.0  # a stable level below this means "bowl not on the scale"


@dataclass
class Plateau:
    start: int
    end: int
    level: float
    n: int

    @property
    def absent(self) -> bool:
        return self.level < ABSENT_MAX_G


@dataclass
class Analysis:
    plateaus: list[Plateau] = field(default_factory=list)
    events: list[dict[str, Any]] = field(default_factory=list)


def smooth(values: list[float], k: int = 5) -> list[float]:
    h = k // 2
    return [median(values[max(0, i - h): i + h + 1]) for i in range(len(values))]


def plateaus(points: list[tuple[int, float]], noise: float = NOISE_G, min_points: int = MIN_POINTS) -> list[Plateau]:
    if not points:
        return []
    vals = smooth([g for _, g in points])
    out: list[Plateau] = []
    group: list[int] = [0]

    def close() -> None:
        if len(group) >= min_points:
            g = [vals[i] for i in group]
            out.append(Plateau(points[group[0]][0], points[group[-1]][0], round(median(g), 1), len(group)))

    for i in range(1, len(vals)):
        anchor = median(vals[j] for j in group[:min_points])  # the level the group started at: slow drift cannot stretch a group
        if abs(vals[i] - median(vals[j] for j in group)) < noise and abs(vals[i] - anchor) < noise:
            group.append(i)
        else:
            close()
            group = [i]
    close()
    return out


def analyze(points: list[tuple[int, float]], noise: float = NOISE_G) -> Analysis:
    res = Analysis(plateaus=plateaus(points, noise))
    ref: float | None = None          # last counted level with the bowl present
    removed_from: float | None = None  # level just before the bowl was lifted
    for p in res.plateaus:
        if p.absent:
            if ref is not None and removed_from is None:
                removed_from = ref
                res.events.append({"type": "removed", "at": p.start, "fromG": ref, "toG": p.level})
            continue
        if removed_from is not None:
            d = p.level - removed_from
            res.events.append({"type": "returned", "at": p.start, "fromG": removed_from, "toG": p.level})
            if d >= noise:
                res.events.append({"type": "refill", "at": p.start, "fromG": removed_from, "toG": p.level, "deltaG": round(d, 1)})
            elif d <= -noise:
                res.events.append({"type": "uncertain", "at": p.start, "fromG": removed_from, "toG": p.level, "deltaG": round(d, 1)})
            removed_from = None
            ref = p.level
            continue
        if ref is None:
            ref = p.level
            continue
        d = p.level - ref
        if d <= -noise:
            res.events.append({"type": "drop", "at": p.start, "fromG": ref, "toG": p.level, "deltaG": round(d, 1)})
            ref = p.level
        elif d >= noise:
            res.events.append({"type": "refill", "at": p.start, "fromG": ref, "toG": p.level, "deltaG": round(d, 1)})
            ref = p.level
        # else: noise, keep the reference so slow drift still accumulates
    return res


def summary(points: list[tuple[int, float]], now_ms: int, window_ms: int = 24 * 3600 * 1000) -> dict[str, Any]:
    a = analyze(points)
    since = now_ms - window_ms
    ev = [e for e in a.events if e["at"] >= since]
    last = a.plateaus[-1] if a.plateaus else None
    return {
        "currentG": (last.level if last else (round(points[-1][1], 1) if points else None)),
        "bowlPresent": (not last.absent) if last else None,
        "stable": bool(last and points and last.end == points[-1][0]),
        "dropG": round(-sum(e["deltaG"] for e in ev if e["type"] == "drop"), 1),
        "refills": sum(1 for e in ev if e["type"] == "refill"),
        "removals": sum(1 for e in ev if e["type"] == "removed"),
        "events": ev,
        "noiseG": NOISE_G,
    }
