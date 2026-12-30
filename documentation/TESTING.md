# Testing: what was run and what it proves

Run everything:

```bash
cd backend  && PYTHONPATH=.. python -m pytest               # API
cd ..       && python -m pytest ai_engine/tests              # Python engine
cd frontend && npx vitest run                                # browser engine, 3D rig, session, Urdu catalogue
```

| Suite | Tests | What it covers |
|---|---|---|
| `backend/tests` | 60 | registration/login/cookies/rate limits, role and ownership checks, therapist-to-therapist isolation (exercise copies, references), recording validation, approval-before-use, plan creation and archiving, full session round trip, progress/report/CSV, consent withdrawal, data export and account deletion, security headers, static-file serving and path traversal, research summary and CSV (own patients only, no names, formulas neutralised, simulated kept apart), duplicate exercises, abandoned sessions, a physiotherapist who leaves, the start-up column upgrade |
| `ai_engine/tests` | 64 | angle maths, DTW, repetition segmentation, reference learning, evaluator decisions (range, shape, speed, asymmetry, trunk lean, unable-to-assess), template consistency (limits vs demos vs corrections, Urdu present) |
| `frontend/tests` | 107 | **parity**: the JavaScript engine gives the same numbers as the Python engine on shared fixtures; skeleton/recording maths; the whole session state machine (demo, perform, rest, pause, pain, lost tracking, replay after 2 corrections, unable reps never counted); 3D rig kinematics (feet stay on the floor, hips on the chair) and demo player/live mirror; the three characters give equal joint angles; inverted recordings are recognised; the research self-check; every UI string has Urdu |

Also done: the production frontend build (`vite build`), and **end-to-end runs in headless Chrome against the real backend** with the built app:
patient login → simulated-camera session through all three plan exercises to the summary (about 4.5 minutes, real time), including
occluded repetitions being reported as "could not be seen"; therapist: patient list, plan editor, exercise library, make a copy,
record a demonstration with the simulated camera, save draft, approve, add to plan, save plan; Urdu / right-to-left rendering.
Browser console was checked: the only error is the expected `401` of `/api/auth/me` before sign-in.

The backend suite was also run against a real **PostgreSQL 16** server (UTF-8) with identical results, and `database/schema.sql`
was loaded into it without errors.

The visibility rules were mutation-checked: removing each rule makes a test fail.

### Browser tests of the RigVerse redesign (December 2026, Playwright, headless Chromium)

Run against the built app and the real backend with a scratch database:

* every page at 1440, 834 and 390 px wide: no horizontal overflow, one `h1` per page, no console errors except the `401` of `/api/auth/me` before sign-in;
* form errors and focus, password visibility, wrong password, role checks (a patient is sent away from `/research` and `/exercises`; the API answers 403);
* full camera path with the real MediaPipe model and a video of the cartoon as fake webcam: patient registers with a code, therapist records,
  reviews, saves, approves in the studio, makes a plan, patient does the session, results are stored and shown;
* studio: the three characters show identical angles at the same moment, all player controls, simulated mirror;
* camera refused and no camera found; pause, continue, pain stop; keyboard order, menu with Escape, high contrast, reduced motion, Urdu right-to-left.

Bugs found and fixed: a simulated session waited forever if its camera had not been started by hand; two saves at the end of a session
collided (server error 500, hidden before); a recording started at the peak produced a reversed reference.

## Not tested (be aware)

* A real person in front of a real webcam. The real model was run only on a video of the cartoon (see below and LIMITATIONS).
* Docker image build and `docker-compose.yml`.
* Real devices: phones, tablets, Safari, Firefox, GPU delegates, low-end hardware performance.
* Voice synthesis/recognition (browser features; the code paths are unit-tested but no audio was heard).
* Load, concurrency and long-running behaviour.
* Screen readers, formal accessibility audit, and any usability study.
* Clinical validity of the exercises, limits, thresholds and wording.

## How the simulated camera works (and why to be careful with it)

`syntheticPatient.js` generates MediaPipe-style world landmarks for a person who performs the exercise with a repeating mix of
behaviours: good repetition, low range, too fast, hidden (occluded), asymmetric, trunk lean. It lets the whole pipeline run without a
camera. It proves the logic reacts as designed; it does **not** show that real people will be measured correctly.
Sessions run with it are stored with `camera_source = "simulated"`.
