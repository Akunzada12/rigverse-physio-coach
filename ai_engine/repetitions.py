"""Offline repetition segmentation of a 1-D angle signal (used for reference building and for
validating repetition counts against annotated recordings)."""
from __future__ import annotations

import statistics
from dataclasses import dataclass
from typing import Sequence


def smooth(x: Sequence[float], k: int = 5) -> list[float]:
    """Centered moving average (odd window)."""
    n = len(x)
    h = k // 2
    out = []
    for i in range(n):
        lo, hi = max(0, i - h), min(n, i + h + 1)
        out.append(sum(x[lo:hi]) / (hi - lo))
    return out

MAX_EXTEND = 20  # frames; bounds the walk back to rest so slow drift cannot stretch a repetition


@dataclass
class Rep:
    start: int
    peak: int
    end: int


def segment_reps(signal: Sequence[float], rest_frames: int = 10, min_excursion: float = 10.0,
                 start_frac: float = 0.15, peak_frac: float = 0.6) -> tuple[list[Rep], int]:
    """Find repetitions. Returns (reps, direction) where direction=+1 if the movement raises the angle.

    A repetition leaves the rest level (> start_frac of the excursion), reaches at least peak_frac of
    the excursion, and returns to rest (< start_frac).
    """
    x = smooth(list(signal), 5)
    if len(x) < 10:
        return [], 1
    rest = statistics.median(x[: max(3, min(rest_frames, len(x)))])
    dev = [v - rest for v in x]
    direction = 1 if max(dev) >= -min(dev) else -1
    norm = [d * direction for d in dev]
    exc = sorted(norm)[int(0.98 * (len(norm) - 1))]
    if exc < min_excursion:
        return [], direction
    reps: list[Rep] = []
    i, n = 0, len(norm)
    lo, hi = start_frac * exc, peak_frac * exc
    settle = max(0.03 * exc, 1.5)  # "back at rest" tolerance in degrees
    prev_end = 0
    while i < n:
        if norm[i] > lo:
            j, pk = i, i
            while j < n and norm[j] > lo:
                if norm[j] > norm[pk]:
                    pk = j
                j += 1
            if norm[pk] >= hi:
                # Extend both boundaries out to the rest level so a repetition runs rest -> rest. Otherwise the
                # duration is under-estimated and reference/rep curves would start and end at different points.
                s = i
                while s > prev_end and (i - s) < MAX_EXTEND and norm[s - 1] > settle and norm[s - 1] <= norm[s] + 0.5:
                    s -= 1
                e = min(j, n - 1)
                while e < n - 1 and (e - j) < MAX_EXTEND and norm[e + 1] > settle and norm[e + 1] <= norm[e] + 0.5:
                    e += 1
                reps.append(Rep(s, pk, e))
                prev_end = e
                i = e + 1
            else:
                i = j + 1
        else:
            i += 1
    return reps, direction
