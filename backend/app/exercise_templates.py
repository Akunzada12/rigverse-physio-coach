"""Sample exercise templates (12). These are *examples for a prototype*:
they are not clinically validated and must be reviewed/approved by a licensed physiotherapist
before any real patient uses them. Urdu text should be proof-read by a native speaker.

`config` is the contract shared with the frontend engine:
  joints / primary / secondary : joint names; expanded to *_l / *_r according to the plan's side
  limits                       : allowed range for the peak (or trough) of the primary angle, degrees
  tolerance                    : max normalised DTW shape cost (0..1) before "needs correction"
  demo                         : base pose + motion used for the cartoon and the template reference
  trunk_tilt_max               : sideways/compensating lean limit. Where the movement itself leans the body (mini squat,
                                 sit to stand) it is the demonstrated lean plus a margin; a test enforces this.
"""
from __future__ import annotations

from typing import Any

DEFAULT_CORRECTIONS: dict[str, dict[str, str]] = {
    "range_low": {
        "en": "Try to move a little further, but only as far as is comfortable.",
        "ur": "اگر آرام دہ ہو تو حرکت کو تھوڑا اور آگے بڑھائیں۔",
    },
    "range_high": {
        "en": "That went further than the range your physiotherapist approved. Please stay within the demonstrated range.",
        "ur": "یہ حرکت آپ کے فزیوتھراپسٹ کی منظور کردہ حد سے زیادہ تھی۔ براہِ کرم دکھائی گئی حد کے اندر رہیں۔",
    },
    "shape": {
        "en": "Your detected movement differs from the approved reference. Watch the demonstration again.",
        "ur": "آپ کی حرکت منظور شدہ نمونے سے مختلف محسوس ہوئی۔ براہِ کرم کارٹون کو دوبارہ دیکھیں۔",
    },
    "too_fast": {
        "en": "Please move more slowly and smoothly.",
        "ur": "براہِ کرم آہستہ اور ہموار انداز میں حرکت کریں۔",
    },
    "asymmetry": {
        "en": "Try to move both sides evenly, within what is comfortable.",
        "ur": "دونوں طرف یکساں حرکت کرنے کی کوشش کریں، جتنا آرام دہ ہو۔",
    },
    "trunk_lean": {
        "en": "Keep your body upright while you move.",
        "ur": "حرکت کے دوران اپنا جسم سیدھا رکھیں۔",
    },
}

STAND_BASE = {"angles": {"shoulder": 10, "elbow": 172, "hip": 178, "knee": 178}, "shoulder_plane": 90, "hip_plane": 0}
SEAT_BASE = {"angles": {"shoulder": 10, "elbow": 172, "hip": 90, "knee": 90}, "shoulder_plane": 90, "hip_plane": 0}


def _base(seated: bool, **over: Any) -> dict[str, Any]:
    b = {k: (dict(v) if isinstance(v, dict) else v) for k, v in (SEAT_BASE if seated else STAND_BASE).items()}
    for k, v in over.items():
        if k == "angles":
            b["angles"].update(v)
        else:
            b[k] = v
    return b


def _corr(**over: dict[str, str]) -> dict[str, dict[str, str]]:
    out = {k: dict(v) for k, v in DEFAULT_CORRECTIONS.items()}
    out.update(over)
    return out


ARM_UP_LOW = {
    "en": "Try to lift your arms a little higher, but only as far as is comfortable.",
    "ur": "اگر آرام دہ ہو تو بازو تھوڑا اور اوپر اٹھائیں۔",
}
KNEE_LOW = {
    "en": "Try to bend your knees a little more, but only as far as is comfortable.",
    "ur": "اگر آرام دہ ہو تو گھٹنے تھوڑا اور موڑیں۔",
}
SAFETY_EN = "Stop and tell your physiotherapist if you feel pain."
SAFETY_UR = "درد محسوس ہو تو رک جائیں اور اپنے فزیوتھراپسٹ کو بتائیں۔"


def _ex(key, name, name_ur, category, posture, view, en, ur, *, joints, primary, limits, motion,
        secondary=None, base=None, trunk=True, tolerance=0.22, reps=8, rest=20, hold=0.1,
        duration=5000, extras=None, sides=("both", "left", "right"), default_side="both",
        corrections=None, fallback=False, highlight=None, extra_landmarks=None, trunk_max=15) -> dict[str, Any]:
    return {
        "key": key, "name": name, "name_ur": name_ur, "category": category, "posture": posture,
        "instructions": {"en": en + [SAFETY_EN], "ur": ur + [SAFETY_UR]},
        "config": {
            "joints": joints, "primary": primary, "secondary": secondary or [],
            "monitor_trunk": trunk, "trunk_tilt_max": trunk_max, "asymmetry_tol": 25,
            "camera_view": view, "extra_landmarks": extra_landmarks or [],
            "allow_vertical_fallback": fallback,
            "allowed_sides": list(sides), "default_side": default_side,
            "limits": limits, "tolerance": tolerance, "default_reps": reps, "rest_seconds": rest,
            "demo": {"base": base or _base(posture == "seated"), "motion": motion, "hold": hold,
                     "duration_ms": duration, "extras": extras or {}},
            "highlight": highlight or [primary],
            "corrections": corrections or _corr(),
        },
    }


TEMPLATES: list[dict[str, Any]] = [
    _ex("shoulder_abduction", "Shoulder abduction (arms out to the side)", "بازو پہلو کی طرف اٹھانا",
        "upper_body", "standing", "front",
        ["Stand tall with your arms relaxed at your sides.", "Slowly lift your arms out to the side up to shoulder height.",
         "Pause briefly, then lower them slowly."],
        ["سیدھے کھڑے ہوں اور بازو پہلو میں ڈھیلے رکھیں۔", "آہستہ آہستہ بازو پہلو کی طرف کندھے کی اونچائی تک اٹھائیں۔",
         "ذرا رکیں، پھر آہستہ سے نیچے لائیں۔"],
        joints=["shoulder"], primary="shoulder", limits={"extreme_min": 70, "extreme_max": 105},
        motion={"shoulder": [10, 90]}, corrections=_corr(range_low=ARM_UP_LOW)),
    _ex("shoulder_flexion", "Shoulder flexion (arms forward)", "بازو سامنے کی طرف اٹھانا",
        "upper_body", "standing", "side",
        ["Stand tall with your arms at your sides.", "Slowly raise your arms forward to shoulder height.", "Lower them slowly."],
        ["سیدھے کھڑے ہوں اور بازو پہلو میں رکھیں۔", "آہستہ آہستہ بازو سامنے کی طرف کندھے کی اونچائی تک اٹھائیں۔", "آہستہ سے نیچے لائیں۔"],
        joints=["shoulder"], primary="shoulder", limits={"extreme_min": 70, "extreme_max": 110},
        motion={"shoulder": [10, 90]}, base=_base(False, shoulder_plane=0), corrections=_corr(range_low=ARM_UP_LOW)),
    _ex("overhead_reach", "Overhead reach", "بازو سر سے اوپر لے جانا",
        "upper_body", "standing", "front",
        ["Stand tall with your arms at your sides.", "Slowly raise both arms up and overhead as far as is comfortable.",
         "Lower slowly. Do not force the movement."],
        ["سیدھے کھڑے ہوں اور بازو پہلو میں رکھیں۔", "آہستہ آہستہ دونوں بازو سر کے اوپر لے جائیں، جتنا آرام دہ ہو۔",
         "آہستہ سے نیچے لائیں۔ زبردستی نہ کریں۔"],
        joints=["shoulder"], primary="shoulder", limits={"extreme_min": 130, "extreme_max": 178},
        motion={"shoulder": [10, 160]}, base=_base(False, shoulder_plane=25), duration=6500,
        corrections=_corr(range_low=ARM_UP_LOW)),
    _ex("elbow_flexion", "Elbow flexion (arm curl)", "کہنی موڑنا",
        "upper_body", "standing", "front",
        ["Stand tall with your arms at your sides, palms forward.", "Slowly bend your elbows to bring your hands toward your shoulders.",
         "Lower slowly until your arms are straight."],
        ["سیدھے کھڑے ہوں، بازو پہلو میں اور ہتھیلیاں سامنے رکھیں۔", "آہستہ آہستہ کہنیاں موڑ کر ہاتھ کندھوں کی طرف لائیں۔",
         "آہستہ سے بازو سیدھے ہونے تک نیچے لائیں۔"],
        joints=["elbow"], primary="elbow", limits={"extreme_min": 35, "extreme_max": 85},
        motion={"elbow": [172, 50]}, base=_base(False, angles={"shoulder": 12}, shoulder_plane=90),
        corrections=_corr(range_low={"en": "Try to bend your elbows a little more, but only as far as is comfortable.",
                                      "ur": "اگر آرام دہ ہو تو کہنیاں تھوڑا اور موڑیں۔"})),
    _ex("seated_shoulder_abduction", "Seated shoulder abduction", "بیٹھ کر بازو پہلو کی طرف اٹھانا",
        "seated", "seated", "front",
        ["Sit tall on a sturdy chair with your arms at your sides.", "Slowly lift your arms out to the side up to shoulder height.",
         "Lower slowly."],
        ["مضبوط کرسی پر سیدھے بیٹھیں اور بازو پہلو میں رکھیں۔", "آہستہ آہستہ بازو پہلو کی طرف کندھے کی اونچائی تک اٹھائیں۔", "آہستہ سے نیچے لائیں۔"],
        joints=["shoulder"], primary="shoulder", limits={"extreme_min": 65, "extreme_max": 105},
        motion={"shoulder": [10, 85]}, fallback=True, corrections=_corr(range_low=ARM_UP_LOW)),
    _ex("seated_shoulder_flexion", "Seated shoulder flexion (arms forward)", "بیٹھ کر بازو سامنے اٹھانا",
        "seated", "seated", "side",
        ["Sit tall on a sturdy chair with your arms at your sides.", "Slowly raise your arms forward to shoulder height.", "Lower slowly."],
        ["مضبوط کرسی پر سیدھے بیٹھیں اور بازو پہلو میں رکھیں۔", "آہستہ آہستہ بازو سامنے کندھے کی اونچائی تک اٹھائیں۔", "آہستہ سے نیچے لائیں۔"],
        joints=["shoulder"], primary="shoulder", limits={"extreme_min": 65, "extreme_max": 110},
        motion={"shoulder": [10, 85]}, base=_base(True, shoulder_plane=0), fallback=True,
        corrections=_corr(range_low=ARM_UP_LOW)),
    _ex("seated_elbow_flexion", "Seated elbow flexion", "بیٹھ کر کہنی موڑنا",
        "seated", "seated", "front",
        ["Sit tall on a sturdy chair with your arms at your sides.", "Slowly bend your elbows to bring your hands toward your shoulders.",
         "Lower slowly until your arms are straight."],
        ["مضبوط کرسی پر سیدھے بیٹھیں اور بازو پہلو میں رکھیں۔", "آہستہ آہستہ کہنیاں موڑ کر ہاتھ کندھوں کی طرف لائیں۔", "آہستہ سے بازو سیدھے ہونے تک نیچے لائیں۔"],
        joints=["elbow"], primary="elbow", limits={"extreme_min": 35, "extreme_max": 90}, trunk=False,
        motion={"elbow": [172, 55]}, base=_base(True, angles={"shoulder": 12}),
        corrections=_corr(range_low={"en": "Try to bend your elbows a little more, but only as far as is comfortable.",
                                      "ur": "اگر آرام دہ ہو تو کہنیاں تھوڑا اور موڑیں۔"})),
    _ex("seated_knee_extension", "Seated knee extension", "بیٹھ کر گھٹنا سیدھا کرنا",
        "seated", "seated", "side",
        ["Sit tall on a sturdy chair with both feet on the floor.", "Slowly straighten one knee, lifting your foot forward.",
         "Pause briefly, then lower your foot slowly."],
        ["مضبوط کرسی پر سیدھے بیٹھیں، دونوں پاؤں فرش پر رکھیں۔", "آہستہ آہستہ ایک گھٹنا سیدھا کریں اور پاؤں سامنے اٹھائیں۔",
         "ذرا رکیں، پھر پاؤں آہستہ سے نیچے لائیں۔"],
        joints=["knee"], primary="knee", limits={"extreme_min": 140, "extreme_max": 180}, trunk=False,
        motion={"knee": [90, 160]}, sides=("left", "right", "both"), default_side="right",
        corrections=_corr(range_low={"en": "Try to straighten your knee a little more, but only as far as is comfortable.",
                                      "ur": "اگر آرام دہ ہو تو گھٹنا تھوڑا اور سیدھا کریں۔"}),
        extra_landmarks=[23, 24]),
    _ex("mini_squat", "Mini squat", "ہلکا سا اسکوائٹ (گھٹنے ہلکے موڑنا)",
        "lower_body", "standing", "front",
        ["Stand with your feet shoulder-width apart, holding a stable support if needed.",
         "Slowly bend your knees as if to sit back a little, keeping your heels down.", "Push through your feet to stand tall again."],
        ["پاؤں کندھوں کی چوڑائی پر رکھ کر کھڑے ہوں، ضرورت ہو تو کسی مضبوط چیز کا سہارا لیں۔",
         "آہستہ آہستہ گھٹنے موڑیں جیسے تھوڑا پیچھے بیٹھ رہے ہوں، ایڑیاں زمین پر رکھیں۔", "پاؤں پر زور دے کر دوبارہ سیدھے کھڑے ہوں۔"],
        joints=["knee"], primary="knee", limits={"extreme_min": 115, "extreme_max": 155},
        motion={"knee": [178, 135], "hip": [178, 135]}, extras={"trunk_flex": {"scale": 20, "shape": "linear"}},
        duration=6000, trunk_max=35, corrections=_corr(range_low=KNEE_LOW)),
    _ex("standing_knee_flexion", "Standing knee flexion (heel lift)", "کھڑے ہو کر گھٹنا موڑنا",
        "lower_body", "standing", "side",
        ["Stand tall holding a stable support.", "Slowly bend one knee, lifting your heel toward your buttock.", "Lower your foot slowly."],
        ["مضبوط سہارا پکڑ کر سیدھے کھڑے ہوں۔", "آہستہ آہستہ ایک گھٹنا موڑیں اور ایڑی کو پیچھے کی طرف اٹھائیں۔", "پاؤں آہستہ سے نیچے لائیں۔"],
        joints=["knee"], primary="knee", limits={"extreme_min": 75, "extreme_max": 120},
        motion={"knee": [178, 95]}, sides=("left", "right"), default_side="right",
        corrections=_corr(range_low=KNEE_LOW)),
    _ex("standing_leg_raise", "Standing straight-leg raise (forward)", "کھڑے ہو کر ٹانگ سامنے اٹھانا",
        "lower_body", "standing", "side",
        ["Stand tall holding a stable support.", "Keeping your knee straight, slowly lift one leg forward.", "Lower it slowly."],
        ["مضبوط سہارا پکڑ کر سیدھے کھڑے ہوں۔", "گھٹنا سیدھا رکھ کر آہستہ آہستہ ایک ٹانگ سامنے اٹھائیں۔", "آہستہ سے نیچے لائیں۔"],
        joints=["hip"], primary="hip", secondary=["knee"], limits={"extreme_min": 120, "extreme_max": 160},
        motion={"hip": [178, 140]}, sides=("left", "right"), default_side="right", tolerance=0.3,
        corrections=_corr(range_low={"en": "Try to lift your leg a little higher, but only as far as is comfortable.",
                                      "ur": "اگر آرام دہ ہو تو ٹانگ تھوڑا اور اوپر اٹھائیں۔"})),
    _ex("sit_to_stand", "Sit to stand", "کرسی سے اٹھنا اور بیٹھنا",
        "lower_body", "seated", "side",
        ["Sit near the front of a sturdy chair with your feet flat. Keep a stable support within reach.",
         "Lean forward slightly and stand up slowly.", "Sit back down slowly and with control."],
        ["مضبوط کرسی کے اگلے حصے پر بیٹھیں، پاؤں فرش پر رکھیں۔ کوئی مضبوط سہارا قریب رکھیں۔",
         "ذرا آگے جھکیں اور آہستہ سے کھڑے ہوں۔", "قابو کے ساتھ آہستہ سے واپس بیٹھ جائیں۔"],
        joints=["knee"], secondary=["hip"], primary="knee", limits={"extreme_min": 160, "extreme_max": 185},
        motion={"knee": [90, 176], "hip": [90, 176]}, extras={"trunk_flex": {"scale": 15, "shape": "bump"}}, trunk_max=30,
        duration=6500, tolerance=0.3, rest=30,
        corrections=_corr(range_low={"en": "Try to stand up a little more fully, only if it is safe and comfortable.",
                                      "ur": "اگر محفوظ اور آرام دہ ہو تو تھوڑا اور پورا کھڑے ہونے کی کوشش کریں۔"})),
]
