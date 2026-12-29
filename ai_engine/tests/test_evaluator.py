"""Evaluator behaviour, plus the full pipeline: noisy synthetic patient -> segmentation -> evaluation."""
import copy
import random
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app.exercise_templates import TEMPLATES  # noqa: E402

from ai_engine.dtw import resample  # noqa: E402
from ai_engine.evaluator import evaluate_rep  # noqa: E402
from ai_engine.features import expand_joints  # noqa: E402
from ai_engine.reference_learning import build_template_sequence, template_profile  # noqa: E402
from ai_engine.repetitions import segment_reps, smooth  # noqa: E402

BY_KEY = {t["key"]: t for t in TEMPLATES}


def setup(key, side=None):
    t = BY_KEY[key]
    c = t["config"]
    side = side or c["default_side"]
    ref = build_template_sequence(c, "both")
    primary = expand_joints([c["primary"]], side)
    tracked = expand_joints(c["joints"] + c["secondary"], side)
    rest = sum(ref["angles"][primary[0]][:3]) / 3
    ext = max(ref["angles"][primary[0]], key=lambda v: abs(v - rest))
    cfg = {"primary": primary, "tracked": tracked, "limits": c["limits"], "tolerance": c["tolerance"],
           "direction": 1 if ext > rest else -1, "asymmetry_tol": c["asymmetry_tol"], "trunk_tilt_max": c["trunk_tilt_max"]}
    return t, ref, cfg


def good_rep(ref, cfg, scale_time=1.0):
    return {"duration_ms": ref["duration_ms"] * scale_time, "angles": {k: list(ref["angles"][k]) for k in cfg["tracked"]},
            "valid_fraction": 0.98, "mean_visibility": 0.92, "trunk_max": 4.0}


def scaled(rep, cfg, factor):
    """Scale the primary movement's amplitude around its rest level (a patient who moves less / more)."""
    out = copy.deepcopy(rep)
    for k in cfg["primary"]:
        rest = sum(out["angles"][k][:3]) / 3
        out["angles"][k] = [rest + (v - rest) * factor for v in out["angles"][k]]
    return out


@pytest.mark.parametrize("key", [t["key"] for t in TEMPLATES])
def test_every_template_passes_its_own_reference_and_limits(key):
    """Consistency of the shipped catalogue: the demonstrated movement must sit inside its own approved range."""
    t, ref, cfg = setup(key)
    res = evaluate_rep(good_rep(ref, cfg), ref, cfg)
    assert res["outcome"] == "criteria_met", (key, res, t["config"]["limits"])
    assert res["dtw_cost"] == pytest.approx(0, abs=1e-6)


def test_low_confidence_is_never_judged_as_a_movement_error():
    _, ref, cfg = setup("seated_shoulder_abduction", "both")
    for vf, mv in ((0.5, 0.95), (0.95, 0.4), (0.0, 0.0)):
        rep = good_rep(ref, cfg) | {"valid_fraction": vf, "mean_visibility": mv}
        res = evaluate_rep(rep, ref, cfg)
        assert res["outcome"] == "unable_to_assess" and res["reasons"] == ["low_confidence"]
        assert res["dtw_cost"] is None and res["peak"] is None
    # even a terrible movement is "unable to assess" while the tracking is unreliable
    bad = scaled(good_rep(ref, cfg) | {"valid_fraction": 0.3}, cfg, 0.2)
    assert evaluate_rep(bad, ref, cfg)["outcome"] == "unable_to_assess"


def test_range_checks_are_direction_aware_and_use_therapist_limits():
    _, ref, cfg = setup("seated_shoulder_abduction", "both")
    rep = good_rep(ref, cfg)
    low = evaluate_rep(scaled(rep, cfg, 0.5), ref, cfg)
    assert low["outcome"] == "needs_correction" and "range_low" in low["reasons"]
    high = evaluate_rep(scaled(rep, cfg, 1.5), ref, cfg)
    assert "range_high" in high["reasons"] and "range_low" not in high["reasons"]
    # narrowing the physiotherapist's limits changes the verdict for the same movement
    tight = {**cfg, "limits": {"extreme_min": 60, "extreme_max": 80}}
    assert "range_high" in evaluate_rep(rep, ref, tight)["reasons"]
    # decreasing-angle movement (elbow flexion): not bending enough is range_low, bending too far is range_high
    _, eref, ecfg = setup("elbow_flexion", "both")
    assert ecfg["direction"] == -1
    erep = good_rep(eref, ecfg)
    assert evaluate_rep(erep, eref, ecfg)["outcome"] == "criteria_met"
    assert "range_low" in evaluate_rep(scaled(erep, ecfg, 0.4), eref, ecfg)["reasons"]
    assert "range_high" in evaluate_rep(scaled(erep, ecfg, 1.4), eref, ecfg)["reasons"]


def test_too_fast_asymmetry_trunk_and_shape():
    _, ref, cfg = setup("seated_shoulder_abduction", "both")
    rep = good_rep(ref, cfg)
    assert evaluate_rep(good_rep(ref, cfg, scale_time=0.9), ref, cfg)["outcome"] == "criteria_met"  # a bit quicker is fine
    assert evaluate_rep(good_rep(ref, cfg, scale_time=0.3), ref, cfg)["reasons"] == ["too_fast"]
    r_key = cfg["primary"][0]

    def right_scaled(factor):
        out = copy.deepcopy(rep)
        rest = sum(out["angles"][r_key][:3]) / 3
        out["angles"][r_key] = [rest + (v - rest) * factor for v in out["angles"][r_key]]
        return out
    peak = max(ref["angles"][r_key])
    rest = sum(ref["angles"][r_key][:3]) / 3
    tol = cfg["asymmetry_tol"]
    just_inside = 1 - (tol - 3) / (peak - rest)   # left/right peak difference = tol - 3 degrees
    just_outside = 1 - (tol + 5) / (peak - rest)  # left/right peak difference = tol + 5 degrees
    assert "asymmetry" not in evaluate_rep(right_scaled(just_inside), ref, cfg)["reasons"]
    assert "asymmetry" in evaluate_rep(right_scaled(just_outside), ref, cfg)["reasons"]
    # a single-sided plan has nothing to compare, so asymmetry is never reported
    one = {**cfg, "primary": cfg["primary"][:1], "tracked": cfg["tracked"][:1]}
    assert "asymmetry" not in evaluate_rep(right_scaled(0.3), ref, one)["reasons"]
    assert evaluate_rep(rep | {"trunk_max": 22.0}, ref, cfg)["reasons"] == ["trunk_lean"]
    jerky = copy.deepcopy(rep)  # right peak and limits fine, but movement is a plateau/step rather than the demonstrated curve
    for k in cfg["tracked"]:
        a = jerky["angles"][k]
        jerky["angles"][k] = [a[0] if i < 60 else a[len(a) // 2] for i in range(len(a))]
    res = evaluate_rep(jerky, ref, cfg)
    assert res["outcome"] == "needs_correction" and "shape" in res["reasons"]


def test_reason_priority_order_is_stable():
    _, ref, cfg = setup("seated_shoulder_abduction", "both")
    rep = scaled(good_rep(ref, cfg, scale_time=0.2) | {"trunk_max": 30}, cfg, 0.4)
    reasons = evaluate_rep(rep, ref, cfg)["reasons"]
    order = ["range_high", "range_low", "trunk_lean", "asymmetry", "too_fast", "shape"]
    assert reasons == sorted(reasons, key=order.index) and reasons[0] == "range_low"
    assert {"range_low", "trunk_lean", "too_fast"} <= set(reasons)


def synthetic_patient(ref, cfg, n_reps, rng, amp=1.0, speed=1.0, noise=1.2, pause=14):
    """A patient performing the exercise: the template curve (stretched in time, scaled in amplitude) plus sensor noise."""
    keys = cfg["tracked"]
    total = {k: [] for k in keys}
    frames_per_rep = int(ref["duration_ms"] / 1000 * 15 / speed)
    for _ in range(n_reps):
        for k in keys:
            curve = resample(ref["angles"][k], frames_per_rep)
            rest = curve[0]
            total[k] += [rest + (v - rest) * (amp if k in cfg["primary"] else 1.0) for v in curve]
            total[k] += [curve[-1]] * pause
    lead = {k: [total[k][0]] * 12 for k in keys}
    return {k: [v + rng.gauss(0, noise) for v in lead[k] + total[k]] for k in keys}


def run_pipeline(ref, cfg, frames, fps=15):
    sig = [sum(frames[k][i] for k in cfg["primary"]) / len(cfg["primary"]) for i in range(len(frames[cfg["primary"][0]]))]
    reps, _ = segment_reps(sig)
    out = []
    for r in reps:
        seg = {k: smooth(frames[k], 5)[r.start: r.end + 1] for k in cfg["tracked"]}
        out.append(evaluate_rep({"duration_ms": (r.end - r.start) / fps * 1000, "angles": seg, "valid_fraction": 0.97,
                                 "mean_visibility": 0.9, "trunk_max": 5.0}, ref, cfg))
    return out


@pytest.mark.parametrize("key", ["seated_shoulder_abduction", "seated_knee_extension", "sit_to_stand", "elbow_flexion", "shoulder_abduction"])
def test_pipeline_good_noisy_patient_is_accepted(key):
    """Guards against the failure users hate most: correct movement flagged as wrong."""
    _, ref, cfg = setup(key)
    flagged = total = 0
    for seed in range(15):
        res = run_pipeline(ref, cfg, synthetic_patient(ref, cfg, 6, random.Random(seed)))
        assert len(res) == 6, f"{key} seed {seed}: counted {len(res)} reps"
        total += len(res)
        flagged += sum(r["outcome"] != "criteria_met" for r in res)
    assert flagged / total <= 0.03, f"{key}: {flagged}/{total} good reps flagged"


@pytest.mark.parametrize("key", ["seated_shoulder_abduction", "seated_knee_extension", "elbow_flexion"])
def test_pipeline_bad_movements_are_caught(key):
    _, ref, cfg = setup(key)
    rng = random.Random(7)
    small = run_pipeline(ref, cfg, synthetic_patient(ref, cfg, 5, rng, amp=0.55))
    assert len(small) == 5 and all("range_low" in r["reasons"] for r in small)
    fast = run_pipeline(ref, cfg, synthetic_patient(ref, cfg, 5, rng, speed=3.0))
    assert len(fast) == 5 and all("too_fast" in r["reasons"] for r in fast)
