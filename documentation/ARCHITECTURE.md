# Architecture

```
 Patient / physiotherapist browser                                 Server (one container)
┌────────────────────────────────────────────────────┐            ┌─────────────────────────────┐
│ React UI  (pages, i18n EN/UR, accessibility prefs) │  JSON/HTTPS│ FastAPI                      │
│    │                                               │◄──────────►│  auth · exercises · plans    │
│ Camera ─► MediaPipe Pose (WASM, in the browser)    │  numbers   │  sessions · progress · privacy│
│    │      world landmarks, per frame               │  only      │ SQLAlchemy ─► PostgreSQL /   │
│    ▼                                               │            │               SQLite         │
│ AI engine (src/engine)                             │            │ serves the built React app   │
│   angles → reps → confidence gate → DTW/range/…    │            └─────────────────────────────┘
│   → decision → session state machine               │
│    │                │                              │
│    ▼                ▼                              │
│ Feedback (text, voice)   3D cartoon (Three.js)     │   video and raw landmarks never leave the browser
└────────────────────────────────────────────────────┘
```

## Layers (from the architecture document) and where they are

| # | Layer | Code |
|---|---|---|
| 1 | Frontend | `frontend/src/pages`, `components`, `context`, `i18n`, `services` |
| 2 | Camera + browser pose | `pose-tracking/cameraManager.js`, `poseTracker.js` (MediaPipe), `syntheticTracker.js` (simulated), `quality.js` (light/framing hints) |
| 3 | Computer vision | `engine/skeleton.js` (landmarks → joint angles, trunk lean, planes), `engine/filters.js` (One-Euro smoothing) |
| 4 | AI | `engine/evaluator.js`, `dtw.js`, `repCounter.js`, `referenceBuilder.js`; Python twin in `ai_engine/` |
| 5 | Feedback | `engine/messages.js` (predefined EN/UR messages), `voice-assistant/voice.js` |
| 6 | 3D animation | `three-animation/` (`cartoonRig`, `proportions` = the three characters, `demoPlayer`, `sceneManager`, `CartoonView`); player, timeline and joint table in `components/motion/` |
| 7 | Backend | `backend/app` |
| 8 | Database | `backend/app/models.py`, `database/schema.sql` |

## Decision pipeline for one repetition

1. **Frame**: MediaPipe gives 33 world landmarks (metres) with visibility. Joint angles are computed for the exercise's joints
   (`shoulder_r/l`, `elbow_r/l`, `hip_r/l`, `knee_r/l`) plus trunk lean, then smoothed.
2. **Segmentation**: the repetition counter finds start posture (held 600 ms) → movement → return, giving one curve per repetition.
3. **Confidence gate** (before any judgement): at least 80 % of samples valid and mean visibility at least 0.6, otherwise the result is
   `unable_to_assess`. Such a repetition is never counted and never penalised.
4. **Checks** against the plan item (reference + limits chosen by the therapist), in this order of priority when several fail:
   `range_high` and `range_low` (direction-aware peak versus the permitted range), `trunk_lean`, `asymmetry` (left/right difference above
   25 degrees), `too_fast`, `shape` (DTW distance to the reference curve above the tolerance, default 0.22).
5. **Outcome**: *criteria met*, *needs correction* (one predefined message for the highest-priority reason) or *unable to assess*.
6. **Session state machine** (`sessionEngine.js`): `DEMO → PERFORM → REST → … → DONE`, with `PAUSED_USER`, `PAUSED_UNABLE`, `PAUSED_PAIN`.
   Two corrections in a row replay the demonstration; three unable-to-assess in a row pause; tracking lost for more than 4 s pauses (and
   resumes after 1.5 s of valid tracking); attempts are capped at min(3 x target, 40); a pain report pauses with no automatic resume.

The Python engine in `ai_engine/` implements the same algorithms and generates fixtures (`ai_engine/tools/make_parity_fixtures.py`) that the
JavaScript tests must reproduce, so the two cannot drift silently. **After changing any exercise template or algorithm, regenerate the
fixtures** (`python ai_engine/tools/make_parity_fixtures.py`) and run all three test suites.

## Coordinate conventions (the usual source of bugs)

* MediaPipe world space ("MP"): metres, origin at the hips, **y points down**, the subject's right side is negative x (landmark 12), z is negative toward the camera.
* Cartoon space ("A"): y up, +x is the patient's right, +z faces the viewer; `A = (-x, -y, -z)` of MP. The cartoon therefore acts as a mirror.
* Joint triples (proximal, joint, distal) by MediaPipe index: `shoulder_r (24,12,14)`, `elbow_r (12,14,16)`, `hip_r (12,24,26)`, `knee_r (24,26,28)`, and the left side with 23/11/13/15/25/27.

## Exercise templates and references

`backend/app/exercise_templates.py` defines 12 sample exercises (4 standing upper body, 4 seated, 4 lower body): joints, posture, limits,
speed, trunk-lean limit, correction messages (EN + UR), instructions, and an analytic demo curve. A *reference* is the movement curve
stored per exercise and approved by a physiotherapist: either the sample curve (approving it creates the therapist's own approved
copy) or a recording made in the browser (`RecordReference.jsx`: 5 s countdown, 3-5 repetitions, gap filling, averaging into one
representative repetition, cartoon replay for review). A recording that starts at the peak instead of at rest is rejected, because it would teach the movement backwards.

The character (`user preference "character"`) changes only the look. `proportions.js` holds limb lengths and `tests/characters.test.js` checks that
every body gives the same joint angles for every template. Comparison never reads the character.

## Data model (15 tables)

`users`, `physiotherapists`, `patients`, `consents`, `user_preferences`, `exercises`, `exercise_references`, `reference_measurements`,
`exercise_plans`, `plan_exercises`, `sessions`, `movement_results`, `repetition_records`, `patient_checkins`, `progress_reports`.
See `database/schema.sql`. Visibility: shared templates are visible to everybody; a therapist's own copies only to them; a patient sees
templates and the exercises in their own plans. A plan may only use a reference the same therapist approved (or approved a copy of).

## API summary (all under `/api`, JSON; cookie or Bearer token)

| Area | Endpoints |
|---|---|
| Auth | `POST auth/register`, `auth/login`, `auth/logout`, `GET auth/me`, `POST auth/link-therapist`, `auth/unlink-therapist` |
| Exercises | `GET exercises`, `GET/PATCH exercises/{id}`, `POST exercises/clone`, `GET exercises/{id}/references` |
| References | `POST references/record`, `POST references/approve`, `GET references/{id}` |
| Plans | `POST plans`, `GET plans/{patient_id}`, `GET plans/detail/{plan_id}`, `PATCH plans/{plan_id}` |
| Sessions | `POST sessions`, `POST sessions/{id}/results`, `POST sessions/{id}/checkin`, `POST sessions/{id}/finish`, `GET sessions/{id}` |
| Dashboards | `GET patient/dashboard`, `PUT patient/profile`, `GET therapist/dashboard`, `GET therapist/patients/{id}` |
| Progress | `GET progress/{patient_id}?days=&data=camera\|simulated`, `GET/POST reports/{patient_id}` (json or csv), `GET reports/{patient_id}/saved` |
| Research | `GET research/summary`, `GET research/repetitions.csv?data=camera\|simulated` (one row per repetition, patients as numbers) (physiotherapist only, own linked patients; read-only; real camera and simulated kept apart) |
| Privacy / prefs | `GET/POST privacy/consents`, `GET privacy/export`, `POST privacy/delete-account`, `GET/PUT preferences`, `GET health` |

Interactive docs at `/api/docs` when `ENABLE_DOCS=true`.
