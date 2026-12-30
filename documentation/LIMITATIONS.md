# Known limitations (read before any clinical use)

This is a working prototype built from the architecture document. It was tested as described in
[TESTING.md](TESTING.md). These are the things it does **not** do or that have **not** been verified.

## Not verified with real people or real cameras
* **No real person has been tracked.** In December 2026 the real MediaPipe model (lite, GPU) was run in Chrome on a *video of the cartoon
  character* used as a fake webcam: about 25 frames per second, peak shoulder angle 88.6 to 89.4 degrees in 9 repetitions of a 90 degree movement.
  That shows the camera path works; it is **not** an accuracy result for people. Do a trial with a real webcam before anything else.
* **Trunk lean may be over-reported.** In that same test all 9 repetitions were marked "trunk lean" although the figure stood upright.
  The model may misjudge the depth of a cartoon, or the 15 degree limit may be too strict. Check this first with a real person.
* **Accuracy against real movement is unknown.** Joint angles come from MediaPipe's 3D "world" landmarks. Measured on analytic
  poses, the shoulder angle (hip-shoulder-elbow) shows a bias of about +10° compared with the exact value. This is one reason the
  physiotherapist's own recording is the primary reference: the same bias then appears in the reference and the patient.
  No comparison with motion capture or a goniometer was done.
* **Repetition counting and correction thresholds are unvalidated.** Defaults (range, shape tolerance 0.22, speed, asymmetry 25°,
  trunk lean 15° or per-exercise) were chosen for plausible behaviour on synthetic data. They need tuning with real patients.
* No usability testing with patients, older adults, or people with disabilities was done, and no formal accessibility audit.
  Accessibility features that exist: large text scale, high-contrast mode, reduced motion, captions for all spoken messages,
  keyboard operation, visible focus, `aria-live` feedback. They have not been checked with a screen reader.

## Clinical content
* The 12 exercise templates are **samples**: their sample reference curves are analytic (smooth up-and-down curves), not recorded
  from people, and their default limits are illustrative. A physiotherapist must review, record real references and set limits.
* Correction wording (English and Urdu) is a first draft. **The Urdu text was written by an AI assistant and has not been reviewed by a
  native speaker or a physiotherapist.** The therapist can edit the wording of their own copy of an exercise.
* The app has no clinical safety logic beyond: permitted limits set by the therapist, the pain button, pausing when the
  patient cannot be seen, and a cap on attempts. It cannot detect pain, falls, dizziness or poor technique that the camera does not show.
* Exercise suitability is the therapist's decision; the software does not screen patients.

## Technical
* **Voice**: spoken guidance uses the browser's speech synthesis. **Urdu voices are missing on many devices**; then the text is
  shown as captions only (the app detects this). Voice *commands* (opt-in) use the browser's speech recognition, which in Chrome
  and Edge sends audio to the browser vendor's cloud service; it is off by default and labelled. Unsupported browsers get no commands.
* **Phone camera**: there is no special phone-streaming protocol. Either open the site (over HTTPS) on the phone itself, or pick the
  phone as the camera when the computer can see it as a camera device (for example iPhone Continuity Camera).
* **3D character**: a procedural cartoon built in code. Importing a designed GLB character is not implemented (see `3d_assets/README.md`).
* **Database**: tables are created with `create_all`; **no migration tool**, only a small start-up step that adds missing columns
  (`backend/app/upgrade.py`). 15 tables (the architecture document listed 14; a
  `user_preferences` table was added).
* **Rate limiting** (login, registration) is in memory, so run one server process, and it resets on restart.
* **Arm direction** on the live screen is information only. It is not part of the repetition result.
* **Tracking speed is not stored** with a session. **The chosen character is stored** for new sessions only (older ones stay empty), and the
  Research page does not compare characters yet. It is the choice made before the session, also on a device that cannot draw 3D.
* No email: there is no password reset, email verification or notification. A therapist or administrator must help users who forget passwords
  (currently by direct database access).
* No audit log of therapist actions, no admin role, no multi-clinic separation: any therapist with the invite code can register.
  A therapist only sees patients linked to them by the patient's own consent.
* No offline mode (the page needs the server and, unless you bundle it, internet access for the pose model).
* The Docker image and compose file were **not built or run** during development (no Docker daemon was available).
* Browsers: tested only in headless Chromium. Safari/iOS and Firefox are expected to work for the camera and 3D but were not tested; WebGL is required.

## Privacy and compliance
* The project follows data-minimising choices (video never leaves the device; see [SAFETY_AND_PRIVACY.md](SAFETY_AND_PRIVACY.md)),
  but it is **not certified** for HIPAA, GDPR or any other regime, and nothing here is legal advice. Data at rest is not encrypted by
  the application (use disk or database encryption), and there is no automatic data-retention schedule.
* The demo seed uses published demo passwords. Never enable it on a reachable server.
