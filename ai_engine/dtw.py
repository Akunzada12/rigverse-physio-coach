"""Dynamic Time Warping on multi-dimensional sequences (pure Python, small inputs)."""
from __future__ import annotations

import math
from typing import Sequence


def resample(series: Sequence[float], n: int) -> list[float]:
    """Linear resampling of a 1-D series to n points."""
    m = len(series)
    if m == 0:
        return [0.0] * n
    if m == 1 or n == 1:
        return [float(series[0])] * n
    out = []
    for i in range(n):
        pos = i * (m - 1) / (n - 1)
        lo = int(math.floor(pos))
        hi = min(lo + 1, m - 1)
        f = pos - lo
        out.append(series[lo] * (1 - f) + series[hi] * f)
    return out


def dtw_cost(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]], band: float = 0.2) -> float:
    """Mean per-step L1 cost (averaged over dimensions) along the optimal warping path.

    a, b: sequences of equal-width vectors. `band` is the Sakoe-Chiba window as a fraction of length.
    """
    n, m = len(a), len(b)
    if n == 0 or m == 0:
        return float("inf")
    w = max(int(band * max(n, m)), abs(n - m)) + 1
    inf = float("inf")
    cost = [[inf] * (m + 1) for _ in range(n + 1)]
    steps = [[0] * (m + 1) for _ in range(n + 1)]
    cost[0][0] = 0.0
    dims = len(a[0])
    for i in range(1, n + 1):
        for j in range(max(1, i - w), min(m, i + w) + 1):
            d = sum(abs(a[i - 1][k] - b[j - 1][k]) for k in range(dims)) / dims
            best, bs = cost[i - 1][j - 1], steps[i - 1][j - 1]
            if cost[i - 1][j] < best:
                best, bs = cost[i - 1][j], steps[i - 1][j]
            if cost[i][j - 1] < best:
                best, bs = cost[i][j - 1], steps[i][j - 1]
            cost[i][j] = best + d
            steps[i][j] = bs + 1
    return cost[n][m] / max(steps[n][m], 1)
