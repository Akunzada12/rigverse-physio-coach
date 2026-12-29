"""ANIMATED AI engine (Python).

The browser runs the real-time loop (frontend/src/engine, same algorithms). This package is
used by the backend (reference summaries) and by the unit tests, which also check that the JavaScript
engine produces the same results (see tools/make_parity_fixtures.py)."""
from .features import JOINTS, angle3, joint_angle, trunk_tilt  # noqa: F401
from .dtw import dtw_cost, resample  # noqa: F401
from .repetitions import segment_reps  # noqa: F401
from .reference_learning import build_reference, build_template_sequence, summarize_sequences  # noqa: F401
from .evaluator import evaluate_rep  # noqa: F401
