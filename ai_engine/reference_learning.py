"""Therapist-recorded exercise learning: turn raw angle recordings into a reference curve."""
from __future__ import annotations

import statistics
from typing import Any, Mapping, Sequence

from .dtw import resample
from .features import expand_joints
from .repetitions import segment_reps, smooth

N_POINTS = 100


def _smoothstep(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def template_profile(p: float, hold: float = 0.1) -> float:
    """0 -> 1 -> (hold) -> 0 over p in [0, 1]."""
    a = (1 - hold) / 2
    if p < a:
        return _smoothstep(p / a)
    if p < a + hold:
        return 1.0
    return _smoothstep((1 - p) / a)


def summarize_sequences(seq: Mapping[str, Any]) -> dict[str, dict[str, float]]:
    """Per-joint summary {rest, extreme, min, max, excursion} from sequence_data['angles']."""
    out: dict[str, dict[str, float]] = {}
    for key, values in seq.get("angles", {}).items():
        vals = [float(v) for v in values]
        if not vals:
            continue
        # a reference runs rest -> rest, so the rest level is read from both ends of the curve
        rest = statistics.median(vals[:3] + vals[-3:])
        extreme = max(vals, key=lambda v: abs(v - rest))
        out[key] = {"rest": round(rest, 2), "extreme": round(extreme, 2), "min": round(min(vals), 2),
                    "max": round(max(vals), 2), "excursion": round(abs(extreme - rest), 2)}
    return out


def build_template_sequence(config: Mapping[str, Any], side: str = "both") -> dict[str, Any]:
    """Analytic sample reference from config['demo']['motion'] (used for seeded template exercises)."""
    demo = config["demo"]
    angles: dict[str, list[float]] = {}
    tracked = expand_joints(list(config["joints"]) + list(config.get("secondary", [])), side)
    base = demo["base"]["angles"]
    for key in tracked:
        joint = key.rsplit("_", 1)[0]
        a, b = demo["motion"].get(joint, [base[joint], base[joint]])
        angles[key] = [round(a + (b - a) * template_profile(i / (N_POINTS - 1), demo.get("hold", 0.1)), 2)
                       for i in range(N_POINTS)]
    seq = {"n": N_POINTS, "angles": angles, "duration_ms": demo.get("duration_ms", 5000),
           "n_reps": 1, "fps": None, "source": "template"}
    seq["summary"] = summarize_sequences(seq)
    return seq


def build_reference(frames: Mapping[str, Sequence[float]], fps: float, primary: Sequence[str],
                    suggest_margin: float = 0.15) -> dict[str, Any]:
    """Build a reference from a recording of one or more repetitions.

    frames: {angle_key: [value per frame]}; primary: keys of the primary joint(s).
    Returns {"ok", "reason", "sequence_data", "suggested_limits", "reps"}; the therapist reviews it.
    """
    keys = list(frames)
    if not keys or not primary:
        return {"ok": False, "reason": "no_data"}
    prim = [smooth(frames[k], 5) for k in primary if k in frames]
    if not prim:
        return {"ok": False, "reason": "primary_missing"}
    signal = [sum(v[i] for v in prim) / len(prim) for i in range(len(prim[0]))]
    reps, direction = segment_reps(signal)
    if not reps:
        return {"ok": False, "reason": "no_repetitions_found"}
    curves: dict[str, list[list[float]]] = {k: [] for k in keys}
    peaks, durations = [], []
    for r in reps:
        for k in keys:
            curves[k].append(resample(smooth(frames[k], 5)[r.start: r.end + 1], N_POINTS))
        seg = signal[r.start: r.end + 1]
        peaks.append(max(seg) if direction > 0 else min(seg))
        durations.append((r.end - r.start) / fps * 1000.0)
    angles = {k: [round(statistics.median(c[i] for c in curves[k]), 2) for i in range(N_POINTS)] for k in keys}
    peak = statistics.median(peaks)
    seq = {"n": N_POINTS, "angles": angles, "duration_ms": round(statistics.median(durations)),
           "n_reps": len(reps), "fps": fps, "source": "recorded", "direction": direction}
    seq["summary"] = summarize_sequences(seq)
    lo, hi = sorted((peak * (1 - suggest_margin), peak * (1 + suggest_margin)))
    return {"ok": True, "sequence_data": seq, "reps": len(reps),
            "suggested_limits": {"extreme_min": round(lo, 1), "extreme_max": round(hi, 1)}}
