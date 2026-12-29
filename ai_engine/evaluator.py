"""Confidence-aware repetition evaluation (Python twin of frontend/src/engine/evaluator.js).

Outcomes: criteria_met | needs_correction | unable_to_assess. Reason codes:
low_confidence, range_low, range_high, shape, too_fast, asymmetry, trunk_lean.
"""
from __future__ import annotations

import statistics
from typing import Any, Mapping, Sequence

from .dtw import dtw_cost, resample

M = 50  # resample length for the shape comparison
MIN_VALID_FRACTION = 0.8
MIN_MEAN_VISIBILITY = 0.6
SECONDARY_SCALE = 30.0
PRIMARY_FLOOR = 8.0


def _shape_vectors(series: Mapping[str, Sequence[float]], keys: Sequence[str], primary: Sequence[str]):
    cols = []
    for k in keys:
        s = resample(series[k], M)
        rest = sum(s[:3]) / 3
        if k in primary:
            exc = max(max(abs(v - rest) for v in s), PRIMARY_FLOOR)
        else:
            exc = SECONDARY_SCALE
        cols.append([(v - rest) / exc for v in s])
    return [[c[i] for c in cols] for i in range(M)]


def evaluate_rep(rep: Mapping[str, Any], ref: Mapping[str, Any], cfg: Mapping[str, Any]) -> dict[str, Any]:
    """rep = {"duration_ms", "angles": {key: [..]}, "valid_fraction", "mean_visibility", "trunk_max"}
    ref = sequence_data; cfg = {"primary": [keys], "tracked": [keys], "limits": {extreme_min, extreme_max},
    "tolerance", "direction", "asymmetry_tol", "trunk_tilt_max"}"""
    confidence = rep["valid_fraction"] * rep["mean_visibility"]
    if rep["valid_fraction"] < MIN_VALID_FRACTION or rep["mean_visibility"] < MIN_MEAN_VISIBILITY:
        return {"outcome": "unable_to_assess", "reasons": ["low_confidence"], "confidence": confidence,
                "dtw_cost": None, "peak": None}
    primary, tracked = list(cfg["primary"]), list(cfg["tracked"])
    direction = cfg.get("direction", 1)
    ext = lambda xs: max(xs) if direction > 0 else min(xs)  # noqa: E731
    peaks = {k: ext(rep["angles"][k]) for k in primary}
    peak = sum(peaks.values()) / len(peaks)
    reasons: list[str] = []
    lim = cfg.get("limits") or {}
    lo, hi = lim.get("extreme_min"), lim.get("extreme_max")
    if lo is not None and hi is not None:
        if direction > 0:
            if peak < lo:
                reasons.append("range_low")
            elif peak > hi:
                reasons.append("range_high")
        else:
            if peak > hi:
                reasons.append("range_low")
            elif peak < lo:
                reasons.append("range_high")
    cost = dtw_cost(_shape_vectors(rep["angles"], tracked, primary),
                    _shape_vectors(ref["angles"], tracked, primary), band=0.2)
    if cost > cfg.get("tolerance", 0.22):
        reasons.append("shape")
    if rep["duration_ms"] < 0.5 * ref.get("duration_ms", 0):
        reasons.append("too_fast")
    asym = cfg.get("asymmetry_tol")
    if asym is not None and len(primary) > 1 and (max(peaks.values()) - min(peaks.values())) > asym:
        reasons.append("asymmetry")
    tmax = cfg.get("trunk_tilt_max")
    if tmax is not None and rep.get("trunk_max") is not None and rep["trunk_max"] > tmax:
        reasons.append("trunk_lean")
    order = ["range_high", "range_low", "trunk_lean", "asymmetry", "too_fast", "shape"]
    reasons.sort(key=order.index)
    return {"outcome": "needs_correction" if reasons else "criteria_met", "reasons": reasons,
            "confidence": confidence, "dtw_cost": round(cost, 4), "peak": round(peak, 2)}
