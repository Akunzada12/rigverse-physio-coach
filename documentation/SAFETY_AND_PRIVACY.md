# Safety and privacy design

## Safety rules built into the software

1. **The AI never prescribes and never raises difficulty.** The plan (exercises, repetitions, side, rest, allowed range) is created
   only by a physiotherapist. The engine only reads it. There is no code path that adds exercises or widens limits.
2. **Only therapist-approved references are used.** A recorded demonstration is a *draft* until the physiotherapist who recorded it
   approves it; plans reject drafts, rejected recordings, and references approved by a different physiotherapist.
3. **Predefined messages only.** Feedback is chosen from a fixed list per exercise (editable by the therapist). Nothing is generated freely.
4. **Not enough information is not failure.** If the camera cannot see the needed joints well enough, the repetition is
   "unable to assess": it is not counted, not penalised, and the patient is told to adjust. Three in a row pause the session; losing
   tracking for more than 4 seconds pauses it.
5. **The patient is always in control.** Pause, stop, skip ("I can't do this one") and the pain button are always visible. Skip and stop
   ask for a second tap to avoid accidents.
6. **Pain stops the session.** "I feel pain" pauses everything, shows a message to contact the physiotherapist, records a pain event
   that the therapist sees on their dashboard, and never resumes automatically; the patient has to confirm before continuing.
7. **Comfort check-ins** before and after a session ("fine / a little uncomfortable / pain"). A "pain" answer before starting does not
   start the exercises.
8. **Limits on effort:** attempts per exercise are capped (3 x the target, at most 40).
9. The app states on every page that it does not diagnose or treat and does not replace the physiotherapist.

## Privacy by design

* **Camera video never leaves the device.** MediaPipe runs in the browser; frames are analysed in memory and not recorded or uploaded.
  Only numbers are sent to the server: per-repetition results and joint-angle summaries.
* **What the server stores:** account (name, email, bcrypt password hash), role, consents, plan, per-session and per-repetition
  results (counts, angle summaries, correction codes, timing), comfort check-ins, optional short free text the patient writes about
  their area of concern, display preferences, saved reports. No video, images or raw landmarks.
* **Consent:** a patient links to a therapist with a 6-character code *and* a consent record; withdrawing consent unlinks them.
  The therapist can see only linked patients.
* **Patient rights built in:** `GET /api/privacy/export` (all of the patient's data as JSON), `POST /api/privacy/delete-account`
  (removes the account and its data; cascade verified by a test), consent history.
* **A physiotherapist who leaves** does not take the patients' history along. If they have patients or plans, the account is
  deactivated and anonymised (login blocked; name, email, qualifications and code removed), patients are unlinked and their active plans
  are paused. Free text they wrote in plans and references stays. Without patients or plans the account is deleted completely.
* **Research CSV:** a physiotherapist can download one row per repetition for their own linked patients. Patients appear as a number
  without name or email. This is pseudonymous, not anonymous: the physiotherapist can still tell who is who. Do not put a patient's name
  in the name of an exercise copy, because exercise names are in the file.
* **Security measures:** bcrypt, httpOnly SameSite=Strict cookie (Secure over HTTPS), login and registration rate limits, role checks on
  every route, strict Content-Security-Policy, `frame-ancestors none`, `nosniff`, no-store on API responses, request size cap, therapist
  sign-up gated by an invite code, path-traversal protection for static files, CSV export protected against spreadsheet formula injection.
* **Voice commands are optional and off by default** because the browser's speech recognition may send audio to its vendor.

## What the operator must still do

Encrypt the database disk, back it up, restrict who administers the server, set a retention policy, inform patients, and
verify compliance with the law that applies to you. See DEPLOYMENT.md checklist and LIMITATIONS.md.
