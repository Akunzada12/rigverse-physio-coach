"""Joint-angle features from MediaPipe-style landmarks (33 points, (x, y, z), y pointing DOWN)."""
from __future__ import annotations

import math
from typing import Sequence

Vec = Sequence[float]

# MediaPipe BlazePose landmark indices: (proximal, joint, distal); angle measured at the joint.
JOINTS: dict[str, tuple[int, int, int]] = {
    "shoulder_r": (24, 12, 14), "shoulder_l": (23, 11, 13),
    "elbow_r": (12, 14, 16), "elbow_l": (11, 13, 15),
    "hip_r": (12, 24, 26), "hip_l": (11, 23, 25),
    "knee_r": (24, 26, 28), "knee_l": (23, 25, 27),
}
TRUNK_LANDMARKS = (11, 12, 23, 24)


def angle3(a: Vec, b: Vec, c: Vec) -> float:
    """Interior angle ABC in degrees (0..180): arccos((A-B).(C-B)/(|A-B||C-B|))."""
    v1 = [a[i] - b[i] for i in range(3)]
    v2 = [c[i] - b[i] for i in range(3)]
    n1 = math.sqrt(sum(x * x for x in v1))
    n2 = math.sqrt(sum(x * x for x in v2))
    if n1 < 1e-9 or n2 < 1e-9:
        return float("nan")
    cos = sum(p * q for p, q in zip(v1, v2)) / (n1 * n2)
    return math.degrees(math.acos(max(-1.0, min(1.0, cos))))


def joint_angle(landmarks: Sequence[Vec], name: str) -> float:
    i, j, k = JOINTS[name]
    return angle3(landmarks[i], landmarks[j], landmarks[k])


def trunk_tilt(landmarks: Sequence[Vec]) -> float:
    """Angle (deg) between the hip-centre -> shoulder-centre axis and vertical (image y is down)."""
    mid = lambda p, q: [(p[i] + q[i]) / 2 for i in range(3)]  # noqa: E731
    sh = mid(landmarks[11], landmarks[12])
    hp = mid(landmarks[23], landmarks[24])
    v = [sh[i] - hp[i] for i in range(3)]
    n = math.sqrt(sum(x * x for x in v))
    if n < 1e-9:
        return float("nan")
    return math.degrees(math.acos(max(-1.0, min(1.0, -v[1] / n))))


def expand_joints(names: Sequence[str], side: str = "both") -> list[str]:
    """['shoulder'] + side -> ['shoulder_r', 'shoulder_l'] (right first, as in the frontend)."""
    sides = {"both": ("r", "l"), "right": ("r",), "left": ("l",)}[side]
    return [f"{n}_{s}" for n in names for s in sides]
