// Sample movements for the public landing page (visitors are not signed in, so the exercise API is not available).
// Copied from backend/app/exercise_templates.py; tests/characters.test.js fails if they drift apart.
export const PREVIEW_MOVEMENTS = [
 {
  "key": "overhead_reach",
  "name": "Overhead reach",
  "name_ur": "بازو سر سے اوپر لے جانا",
  "posture": "standing",
  "config": {
   "joints": [
    "shoulder"
   ],
   "primary": "shoulder",
   "secondary": [],
   "camera_view": "front",
   "default_side": "both",
   "limits": {
    "extreme_min": 130,
    "extreme_max": 178
   },
   "tolerance": 0.22,
   "asymmetry_tol": 25,
   "trunk_tilt_max": 15,
   "demo": {
    "base": {
     "angles": {
      "shoulder": 10,
      "elbow": 172,
      "hip": 178,
      "knee": 178
     },
     "shoulder_plane": 25,
     "hip_plane": 0
    },
    "motion": {
     "shoulder": [
      10,
      160
     ]
    },
    "hold": 0.1,
    "duration_ms": 6500,
    "extras": {}
   },
   "highlight": [
    "shoulder"
   ]
  }
 },
 {
  "key": "shoulder_abduction",
  "name": "Shoulder abduction (arms out to the side)",
  "name_ur": "بازو پہلو کی طرف اٹھانا",
  "posture": "standing",
  "config": {
   "joints": [
    "shoulder"
   ],
   "primary": "shoulder",
   "secondary": [],
   "camera_view": "front",
   "default_side": "both",
   "limits": {
    "extreme_min": 70,
    "extreme_max": 105
   },
   "tolerance": 0.22,
   "asymmetry_tol": 25,
   "trunk_tilt_max": 15,
   "demo": {
    "base": {
     "angles": {
      "shoulder": 10,
      "elbow": 172,
      "hip": 178,
      "knee": 178
     },
     "shoulder_plane": 90,
     "hip_plane": 0
    },
    "motion": {
     "shoulder": [
      10,
      90
     ]
    },
    "hold": 0.1,
    "duration_ms": 5000,
    "extras": {}
   },
   "highlight": [
    "shoulder"
   ],
   "corrections": {
    "range_low": {
     "en": "Try to lift your arms a little higher, but only as far as is comfortable.",
     "ur": "اگر آرام دہ ہو تو بازو تھوڑا اور اوپر اٹھائیں۔"
    },
    "range_high": {
     "en": "That went further than the range your physiotherapist approved. Please stay within the demonstrated range.",
     "ur": "یہ حرکت آپ کے فزیوتھراپسٹ کی منظور کردہ حد سے زیادہ تھی۔ براہِ کرم دکھائی گئی حد کے اندر رہیں۔"
    },
    "shape": {
     "en": "Your detected movement differs from the approved reference. Watch the demonstration again.",
     "ur": "آپ کی حرکت منظور شدہ نمونے سے مختلف محسوس ہوئی۔ براہِ کرم کارٹون کو دوبارہ دیکھیں۔"
    },
    "too_fast": {
     "en": "Please move more slowly and smoothly.",
     "ur": "براہِ کرم آہستہ اور ہموار انداز میں حرکت کریں۔"
    },
    "asymmetry": {
     "en": "Try to move both sides evenly, within what is comfortable.",
     "ur": "دونوں طرف یکساں حرکت کرنے کی کوشش کریں، جتنا آرام دہ ہو۔"
    },
    "trunk_lean": {
     "en": "Keep your body upright while you move.",
     "ur": "حرکت کے دوران اپنا جسم سیدھا رکھیں۔"
    }
   }
  }
 },
 {
  "key": "mini_squat",
  "name": "Mini squat",
  "name_ur": "ہلکا سا اسکوائٹ (گھٹنے ہلکے موڑنا)",
  "posture": "standing",
  "config": {
   "joints": [
    "knee"
   ],
   "primary": "knee",
   "secondary": [],
   "camera_view": "front",
   "default_side": "both",
   "limits": {
    "extreme_min": 115,
    "extreme_max": 155
   },
   "tolerance": 0.22,
   "asymmetry_tol": 25,
   "trunk_tilt_max": 35,
   "demo": {
    "base": {
     "angles": {
      "shoulder": 10,
      "elbow": 172,
      "hip": 178,
      "knee": 178
     },
     "shoulder_plane": 90,
     "hip_plane": 0
    },
    "motion": {
     "knee": [
      178,
      135
     ],
     "hip": [
      178,
      135
     ]
    },
    "hold": 0.1,
    "duration_ms": 6000,
    "extras": {
     "trunk_flex": {
      "scale": 20,
      "shape": "linear"
     }
    }
   },
   "highlight": [
    "knee"
   ]
  }
 },
 {
  "key": "sit_to_stand",
  "name": "Sit to stand",
  "name_ur": "کرسی سے اٹھنا اور بیٹھنا",
  "posture": "seated",
  "config": {
   "joints": [
    "knee"
   ],
   "primary": "knee",
   "secondary": [
    "hip"
   ],
   "camera_view": "side",
   "default_side": "both",
   "limits": {
    "extreme_min": 160,
    "extreme_max": 185
   },
   "tolerance": 0.3,
   "asymmetry_tol": 25,
   "trunk_tilt_max": 30,
   "demo": {
    "base": {
     "angles": {
      "shoulder": 10,
      "elbow": 172,
      "hip": 90,
      "knee": 90
     },
     "shoulder_plane": 90,
     "hip_plane": 0
    },
    "motion": {
     "knee": [
      90,
      176
     ],
     "hip": [
      90,
      176
     ]
    },
    "hold": 0.1,
    "duration_ms": 6500,
    "extras": {
     "trunk_flex": {
      "scale": 15,
      "shape": "bump"
     }
    }
   },
   "highlight": [
    "knee"
   ]
  }
 }
];
