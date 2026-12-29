import math
import random

import pytest

from ai_engine.dtw import dtw_cost, resample
from ai_engine.features import angle3, expand_joints, joint_angle, trunk_tilt
from ai_engine.reference_learning import N_POINTS, build_reference, summarize_sequences
from ai_engine.repetitions import segment_reps, smooth


# ---------------------------------------------------------------- features
def test_angle3_basic_geometry():
    assert angle3((1, 0, 0), (0, 0, 0), (0, 1, 0)) == pytest.approx(90)
    assert angle3((1, 0, 0), (0, 0, 0), (-1, 0, 0)) == pytest.approx(180)
    assert angle3((1, 0, 0), (0, 0, 0), (1, 0, 0)) == pytest.approx(0, abs=1e-6)
    assert angle3((1, 0, 0), (0, 0, 0), (math.cos(math.radians(60)), math.sin(math.radians(60)), 0)) == pytest.approx(60)
    assert math.isnan(angle3((0, 0, 0), (0, 0, 0), (1, 0, 0)))  # degenerate: unknown, never a made-up number


def _skeleton():
    lm = [[0.0, 0.0, 0.0] for _ in range(33)]
    lm[11], lm[12] = [0.2, -1.4, 0], [-0.2, -1.4, 0]  # shoulders (image y points DOWN, so up is negative)
    lm[23], lm[24] = [0.2, -0.9, 0], [-0.2, -0.9, 0]   # hips directly below the shoulders
    return lm


def test_joint_angles_follow_the_documented_convention():
    lm = _skeleton()
    # right arm hanging along the trunk: interior angle hip-shoulder-elbow is ~0 (rest), elbow straight = 180
    lm[14], lm[16] = [-0.2, -1.1, 0], [-0.2, -0.8, 0]
    assert joint_angle(lm, "shoulder_r") == pytest.approx(0, abs=1e-6)
    assert joint_angle(lm, "elbow_r") == pytest.approx(180)
    # arm out to the side at shoulder height: shoulder elevation 90
    lm[14], lm[16] = [-0.7, -1.4, 0], [-1.2, -1.4, 0]
    assert joint_angle(lm, "shoulder_r") == pytest.approx(90)
    # arm straight overhead: 180
    lm[14], lm[16] = [-0.2, -1.9, 0], [-0.2, -2.4, 0]
    assert joint_angle(lm, "shoulder_r") == pytest.approx(180)
    # elbow bent to 90 with the forearm horizontal
    lm[14], lm[16] = [-0.2, -1.1, 0], [-0.5, -1.1, 0]
    assert joint_angle(lm, "elbow_r") == pytest.approx(90)
    # the left side is computed independently from the right (left arm placed straight overhead here)
    lm[13] = [0.2, -1.9, 0]
    assert joint_angle(lm, "shoulder_l") == pytest.approx(180)


def test_trunk_tilt():
    lm = _skeleton()
    assert trunk_tilt(lm) == pytest.approx(0, abs=1e-6)
    lean = math.radians(20)
    for i in (11, 12):  # shift shoulders sideways so the trunk leans 20 degrees (vertical distance is 0.5)
        lm[i][0] += 0.5 * math.tan(lean)
    assert trunk_tilt(lm) == pytest.approx(20, abs=0.01)


def test_expand_joints_order_matches_frontend():
    assert expand_joints(["shoulder", "elbow"], "both") == ["shoulder_r", "shoulder_l", "elbow_r", "elbow_l"]
    assert expand_joints(["knee"], "left") == ["knee_l"]
    with pytest.raises(KeyError):
        expand_joints(["knee"], "middle")


# ---------------------------------------------------------------- dtw
def test_resample_endpoints_and_length():
    out = resample([0, 10, 20], 5)
    assert out == [0, 5, 10, 15, 20]
    assert len(resample([1, 2, 3, 4], 100)) == 100 and resample([7], 3) == [7.0] * 3


def _curve(n, amp=1.0, shift=0.0):
    return [[amp * math.sin(math.pi * min(max(i / (n - 1) + shift, 0), 1))] for i in range(n)]


def test_dtw_identity_warp_and_amplitude():
    a = _curve(50)
    assert dtw_cost(a, a) == pytest.approx(0, abs=1e-12)
    slower = _curve(70)  # same shape, different speed: warping absorbs it
    assert dtw_cost(a, slower) < 0.05
    assert dtw_cost(a, _curve(50, amp=0.5)) > 0.15  # same timing, half the amplitude: clearly different
    assert dtw_cost(a, _curve(50, amp=0.5)) > 5 * dtw_cost(a, slower)
    assert dtw_cost([], a) == float("inf")


# ---------------------------------------------------------------- repetition segmentation
def _signal(n_reps, rest=10.0, peak=90.0, per_rep=40, pause=15, noise=0.0, seed=1):
    rnd = random.Random(seed)
    sig = [rest] * 12
    for _ in range(n_reps):
        for i in range(per_rep):
            sig.append(rest + (peak - rest) * (0.5 - 0.5 * math.cos(2 * math.pi * i / per_rep)))
        sig += [rest] * pause
    return [v + rnd.gauss(0, noise) for v in sig]


@pytest.mark.parametrize("n", [1, 3, 5, 10])
def test_counts_reps_exactly_on_clean_signal(n):
    reps, direction = segment_reps(_signal(n))
    assert len(reps) == n and direction == 1
    assert all(r.start < r.peak < r.end for r in reps)


def test_counts_reps_with_sensor_noise():
    for seed in range(20):
        reps, _ = segment_reps(_signal(6, noise=1.5, seed=seed))
        assert len(reps) == 6, f"seed {seed}"


def test_decreasing_angle_direction_and_flat_signal():
    reps, direction = segment_reps(_signal(4, rest=172, peak=50))
    assert len(reps) == 4 and direction == -1
    assert segment_reps([100.0 + random.Random(2).gauss(0, 0.5) for _ in range(200)])[0] == []  # standing still
    assert segment_reps([1, 2, 3])[0] == []


def test_half_range_wobble_is_not_a_rep():
    sig = _signal(3)
    wobble = [10 + 20 * (0.5 - 0.5 * math.cos(2 * math.pi * i / 30)) for i in range(30)] + [10] * 15
    reps, _ = segment_reps(sig + wobble)
    assert len(reps) == 3


def test_smooth_preserves_length_and_constant():
    assert smooth([5.0] * 9, 5) == [5.0] * 9 and len(smooth(list(range(20)), 5)) == 20


# ---------------------------------------------------------------- reference learning
def test_build_reference_from_recording():
    n = 4
    sig = _signal(n)
    rec = build_reference({"shoulder_r": sig, "shoulder_l": [v + 1 for v in sig]}, fps=15, primary=["shoulder_r", "shoulder_l"])
    assert rec["ok"] and rec["reps"] == n
    seq = rec["sequence_data"]
    assert seq["n"] == N_POINTS and len(seq["angles"]["shoulder_r"]) == N_POINTS
    assert seq["direction"] == 1 and seq["n_reps"] == n
    assert 2000 < seq["duration_ms"] < 5000  # ~40-55 frames at 15 fps
    lim = rec["suggested_limits"]
    assert lim["extreme_min"] < 90 < lim["extreme_max"] and lim["extreme_max"] - lim["extreme_min"] == pytest.approx(27, abs=1)
    s = summarize_sequences(seq)["shoulder_r"]
    # boundaries are resolved to within ~5% of the excursion (the segmenter's rest tolerance): 4 deg of an 80 deg movement
    assert s["rest"] == pytest.approx(10, abs=4) and s["excursion"] == pytest.approx(80, abs=6)


def test_build_reference_failure_modes():
    assert build_reference({}, 15, ["x"])["reason"] == "no_data"
    assert build_reference({"a": [1.0] * 100}, 15, ["b"])["reason"] == "primary_missing"
    assert build_reference({"a": [50.0] * 100}, 15, ["a"])["reason"] == "no_repetitions_found"
