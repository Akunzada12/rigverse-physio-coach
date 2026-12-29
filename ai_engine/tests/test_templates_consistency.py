"""The shipped exercise catalogue must agree with itself: what the cartoon demonstrates has to satisfy the checks
the evaluator applies (otherwise the app would teach a movement and then flag it)."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app.exercise_templates import TEMPLATES  # noqa: E402

from ai_engine.features import expand_joints  # noqa: E402
from ai_engine.reference_learning import build_template_sequence  # noqa: E402


@pytest.mark.parametrize("t", TEMPLATES, ids=[t["key"] for t in TEMPLATES])
def test_demonstrated_lean_is_inside_the_trunk_limit(t):
    c = t["config"]
    lean = c["demo"]["extras"].get("trunk_flex", {}).get("scale", 0)
    if c["monitor_trunk"]:
        assert lean < c["trunk_tilt_max"] - 5, f"{t['key']}: demo leans {lean} deg but the limit is {c['trunk_tilt_max']}"


@pytest.mark.parametrize("t", TEMPLATES, ids=[t["key"] for t in TEMPLATES])
def test_config_is_well_formed(t):
    c = t["config"]
    assert c["primary"] in c["joints"]
    assert c["default_side"] in c["allowed_sides"]
    assert set(c["corrections"]) >= {"range_low", "range_high", "shape", "too_fast", "asymmetry", "trunk_lean"}
    for code, msg in c["corrections"].items():
        assert msg["en"].strip() and msg["ur"].strip(), code
    assert t["instructions"]["en"] and len(t["instructions"]["en"]) == len(t["instructions"]["ur"])
    assert c["limits"]["extreme_min"] < c["limits"]["extreme_max"]
    seq = build_template_sequence(c, "both")
    for k in expand_joints(c["joints"] + c["secondary"], "both"):
        assert k in seq["angles"]
    assert t["posture"] in ("standing", "seated") and t["category"] in ("upper_body", "lower_body", "seated")
