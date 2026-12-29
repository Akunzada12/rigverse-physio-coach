"""Generate cross-language test fixtures: the Python engine is the reference, the JS engine must reproduce it.

    python ai_engine/tools/make_parity_fixtures.py

Writes frontend/tests/fixtures/parity.json (committed, so the JS tests run without Python).
"""
import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

from app.exercise_templates import TEMPLATES  # noqa: E402

from ai_engine.dtw import dtw_cost, resample  # noqa: E402
from ai_engine.evaluator import evaluate_rep  # noqa: E402
from ai_engine.features import angle3, expand_joints  # noqa: E402
from ai_engine.reference_learning import build_reference, build_template_sequence  # noqa: E402
from ai_engine.repetitions import segment_reps  # noqa: E402

rnd = random.Random(2024)
out = {}

out["angle3"] = []
for _ in range(25):
    a, b, c = ([rnd.uniform(-1, 1) for _ in range(3)] for _ in range(3))
    out["angle3"].append({"a": a, "b": b, "c": c, "expected": angle3(a, b, c)})

out["dtw"] = []
for n, m, band, dims in [(50, 50, 0.2, 1), (50, 50, 0.2, 3), (40, 60, 0.2, 2), (50, 50, 0.05, 2), (30, 30, 0.5, 1), (50, 35, 0.2, 4)]:
    a = [[math.sin(i / 7 + rnd.random() * 0.2) * (k + 1) for k in range(dims)] for i in range(n)]
    b = [[math.sin(i / 9 + rnd.random() * 0.2) * (k + 1) + 0.1 for k in range(dims)] for i in range(m)]
    out["dtw"].append({"a": a, "b": b, "band": band, "expected": dtw_cost(a, b, band)})

out["resample"] = []
for n_in, n_out in [(7, 50), (100, 50), (3, 10), (1, 5)]:
    s = [rnd.uniform(0, 100) for _ in range(n_in)]
    out["resample"].append({"series": s, "n": n_out, "expected": resample(s, n_out)})


def signal(n_reps, rest=10.0, peak=90.0, per_rep=40, pause=15, noise=1.0):
    sig = [rest] * 12
    for _ in range(n_reps):
        sig += [rest + (peak - rest) * (0.5 - 0.5 * math.cos(2 * math.pi * i / per_rep)) for i in range(per_rep)] + [rest] * pause
    return [v + rnd.gauss(0, noise) for v in sig]


out["segment"] = []
for kw in [dict(n_reps=3), dict(n_reps=5, noise=2.0), dict(n_reps=4, rest=172, peak=50), dict(n_reps=2, per_rep=25, pause=3)]:
    sig = signal(**kw)
    reps, d = segment_reps(sig)
    out["segment"].append({"signal": sig, "direction": d, "reps": [{"start": r.start, "peak": r.peak, "end": r.end} for r in reps]})

out["build_reference"] = []
for key in ["seated_shoulder_abduction", "elbow_flexion"]:
    t = next(t for t in TEMPLATES if t["key"] == key)
    c = t["config"]
    lo, hi = c["demo"]["motion"][c["primary"]]
    sig = signal(4, rest=lo, peak=hi)
    keys = expand_joints([c["primary"]], "both")
    frames = {k: [v + i * 0.01 for i, v in enumerate(sig)] for k in keys}
    res = build_reference(frames, 15.0, keys)
    out["build_reference"].append({"frames": frames, "fps": 15.0, "primary": keys, "expected": res})

out["evaluate"] = []
for t in TEMPLATES:
    c = t["config"]
    side = c["default_side"]
    ref = build_template_sequence(c, "both")
    primary = expand_joints([c["primary"]], side)
    tracked = expand_joints(c["joints"] + c["secondary"], side)
    rest = sum(ref["angles"][primary[0]][:3]) / 3
    ext = max(ref["angles"][primary[0]], key=lambda v: abs(v - rest))
    cfg = {"primary": primary, "tracked": tracked, "limits": c["limits"], "tolerance": c["tolerance"], "direction": 1 if ext > rest else -1,
           "asymmetry_tol": c["asymmetry_tol"], "trunk_tilt_max": c["trunk_tilt_max"]}
    for variant, (amp, speed, vf, vis, trunk) in {
        "good": (1.0, 1.0, 0.98, 0.9, 4.0), "small": (0.5, 1.0, 0.98, 0.9, 4.0), "large": (1.5, 1.0, 0.98, 0.9, 4.0),
        "fast": (1.0, 0.3, 0.98, 0.9, 4.0), "lean": (1.0, 1.0, 0.98, 0.9, 25.0), "unseen": (1.0, 1.0, 0.5, 0.9, 4.0),
    }.items():
        angles = {}
        for k in tracked:
            curve = ref["angles"][k]
            r0 = sum(curve[:3]) / 3
            sc = amp if k in primary else 1.0
            angles[k] = [r0 + (v - r0) * sc + 0.3 * math.sin(i * 0.9) for i, v in enumerate(resample(curve, 70))]
        rep = {"duration_ms": ref["duration_ms"] * speed, "angles": angles, "valid_fraction": vf, "mean_visibility": vis, "trunk_max": trunk}
        out["evaluate"].append({"key": t["key"], "variant": variant, "rep": rep, "ref": {"angles": ref["angles"], "duration_ms": ref["duration_ms"]},
                                "cfg": cfg, "expected": evaluate_rep(rep, ref, cfg)})

tpl = [{**t, "id": i + 1, "sequence_data": build_template_sequence(t["config"], "both")} for i, t in enumerate(TEMPLATES)]
(ROOT / "frontend" / "tests" / "fixtures" / "templates.json").write_text(json.dumps(tpl))

dest = ROOT / "frontend" / "tests" / "fixtures" / "parity.json"
dest.write_text(json.dumps(out))
print(f"wrote {dest} ({dest.stat().st_size // 1024} KiB): " + ", ".join(f"{k}={len(v)}" for k, v in out.items()))
