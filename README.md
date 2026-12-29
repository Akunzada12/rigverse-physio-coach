<div align="center">

<img src="frontend/public/icon.svg" width="84" alt="RigVerse logo">

# RigVerse

**A 3D cartoon coach for physiotherapy exercises, guided by your webcam and by your own physiotherapist.**

<img src="https://img.shields.io/badge/React-18-0f1d2e?logo=react&logoColor=6fc7bb" alt="React 18">
<img src="https://img.shields.io/badge/Three.js-3D_rig-0f1d2e?logo=threedotjs&logoColor=white" alt="Three.js">
<img src="https://img.shields.io/badge/MediaPipe-in_the_browser-0f1d2e?logo=google&logoColor=white" alt="MediaPipe in the browser">
<img src="https://img.shields.io/badge/FastAPI-backend-0f1d2e?logo=fastapi&logoColor=6fc7bb" alt="FastAPI">
<img src="https://img.shields.io/badge/languages-English_%7C_%D8%A7%D8%B1%D8%AF%D9%88-0f766a" alt="English and Urdu">

<br><br>

<img src="frontend/public/art/standard.webp" height="250" alt="Standard figure with both arms raised">
&nbsp;&nbsp;&nbsp;
<img src="frontend/public/art/long.webp" height="250" alt="Long-limbed figure with both arms raised">
&nbsp;&nbsp;&nbsp;
<img src="frontend/public/art/short.webp" height="250" alt="Short figure with a large head and both arms raised">

*Three bodies, one movement: every character uses the same joint angles.*

[Features](#features) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Tests](#tests) · [Limitations](#honest-limitations) · [Team](#team)

</div>

---

Patients often practise at home with a sheet of drawings and nobody to tell them whether the movement is right.
RigVerse gives them a cartoon coach that shows the exercise **the way their physiotherapist recorded it**, follows them
through the webcam, and offers one clear correction at a time, in English or Urdu.

The software never prescribes an exercise and never makes one harder. It only compares a movement with a reference and
limits that a physiotherapist has approved.

> [!IMPORTANT]
> RigVerse is a research prototype and **not a medical device**. It does not diagnose, treat or replace a physiotherapist,
> and its accuracy with real patients has not been validated.

![Live session: the cartoon coach on the left, the tracked figure on the right, one correction below](documentation/screenshots/after/session-live-2.png)

<div align="center"><sub>A live session. The "webcam" here is a video of the cartoon, not a real person.</sub></div>

## Features

**For patients**
- A cartoon demonstration first, then the coach mirrors the patient's own movement
- Repetition counting with one short, predefined correction at a time
- **I feel pain** stops everything at once and flags it for the physiotherapist
- A repetition the camera could not see is never counted as a mistake
- English and Urdu, captions, large text, high contrast and reduced motion

**For physiotherapists**
- Record a demonstration, review it as a cartoon replay, then approve it
- Build plans with their own repetitions, rest and allowed range of motion
- Motion studio to scrub through any reference and read the joint angles
- Progress, comfort check-ins, pain alerts and CSV export

**For privacy**
- Pose tracking runs in the browser: **camera video never leaves the computer**
- Patients choose whether to share results, and can export or delete their data

<table>
  <tr>
    <td width="50%"><img src="documentation/screenshots/after/studio-d.png" alt="Motion studio with a 3D figure and a table of joint angles"><br><b>Motion studio</b></td>
    <td width="50%"><img src="documentation/screenshots/after/therapist-home-d.png" alt="Physiotherapist dashboard with a pain alert"><br><b>Physiotherapist dashboard</b></td>
  </tr>
  <tr>
    <td><img src="documentation/screenshots/after/session-pain-d.png" alt="The session stopped after pain was reported"><br><b>Pain stop</b></td>
    <td><img src="documentation/screenshots/after/ur-patient-d.png" alt="Patient page in Urdu, laid out right to left"><br><b>Urdu, right to left</b></td>
  </tr>
</table>

<sub>All data shown is demo data. More pictures: <a href="documentation/screenshots">documentation/screenshots</a></sub>

## Quick start

### Without Docker

You need **Node 20+** and **Python 3.11+**.

```bash
# 1. Build the interface (also downloads the pose model)
cd frontend
npm ci
npm run build

# 2. Install the backend
cd ../backend
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Start it with demo accounts:

```bash
# macOS / Linux / Git Bash
SEED_DEMO=true THERAPIST_INVITE_CODE=choose-a-code PYTHONPATH=.. python -m uvicorn app.main:app --port 8000
```

```powershell
# Windows PowerShell
$env:SEED_DEMO="true"; $env:THERAPIST_INVITE_CODE="choose-a-code"; $env:PYTHONPATH=".."
python -m uvicorn app.main:app --port 8000
```

Open **http://localhost:8000**.

### With Docker

```bash
cp .env.example .env     # set POSTGRES_PASSWORD, SECRET_KEY and THERAPIST_INVITE_CODE
docker compose up -d --build
```

HTTPS and real servers: [documentation/DEPLOYMENT.md](documentation/DEPLOYMENT.md). The camera only works on `localhost` or over HTTPS.

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Physiotherapist | `therapist@example.com` | `demo12345` |
| Patient | `patient@example.com` | `demo12345` |

> [!WARNING]
> These passwords are public. Leave `SEED_DEMO` off (the default) on any server that real people can reach.

**No webcam?** Choose **Simulated camera** when starting a session. Simulated results are always labelled and kept apart from real ones.

## How it works

```mermaid
flowchart LR
    subgraph Browser["Patient's browser"]
        Cam["Webcam"] --> Pose["MediaPipe<br>body points"]
        Pose --> Angles["Joint angles"]
        Angles --> Engine["Count repetitions<br>compare with reference"]
        Angles --> Rig["3D character<br>mirrors the movement"]
        Engine --> Say["One correction<br>text and voice"]
    end
    PT["Physiotherapist"] -->|"records and approves"| Ref["Reference<br>and limits"]
    Ref --> Engine
    Engine -->|"counts, peak angles, comfort<br>never video"| API["FastAPI"]
    API --> DB[("SQLite or<br>PostgreSQL")]
    API --> PT
```

1. The physiotherapist performs 3 to 5 slow repetitions. RigVerse averages them into one reference.
2. Nothing reaches a patient until the physiotherapist **approves** it and sets the allowed range.
3. During a session, body points become joint angles, so body size and character choice do not change the result.
4. Each repetition is compared on range, shape (dynamic time warping), speed, symmetry and trunk position.
5. If the camera cannot see well enough, the answer is "could not assess", not "wrong".

More detail: [documentation/ARCHITECTURE.md](documentation/ARCHITECTURE.md)

## Project layout

```
frontend/        React app: pages, engine, pose tracking, 3D characters, voice, translations
backend/         FastAPI app: accounts, roles, plans, sessions, progress, privacy
ai_engine/       Python reference version of the movement engine
database/        PostgreSQL schema
documentation/   Architecture, deployment, testing, safety and privacy, limitations
DESIGN.md        Visual design rules
```

## Tests

```bash
cd backend  && PYTHONPATH=.. python -m pytest    # 38 API tests (pip install -r requirements-dev.txt first)
cd ..       && python -m pytest ai_engine/tests   # 64 engine tests
cd frontend && npx vitest run                     # 96 interface and engine tests
```

The frontend tests check that the JavaScript engine gives the same numbers as the Python one.
What is and is not covered: [documentation/TESTING.md](documentation/TESTING.md)

## Honest limitations

- **No real person has been tracked in testing yet**, only simulated movement and a video of the cartoon character.
- Correction limits are illustrative and need tuning with real people. "Trunk lean" may be reported too often.
- The 12 exercises are samples that a physiotherapist must review before use.
- The Urdu text has not been reviewed by a native speaker.

Full list: [documentation/LIMITATIONS.md](documentation/LIMITATIONS.md) · Safety: [documentation/SAFETY_AND_PRIVACY.md](documentation/SAFETY_AND_PRIVACY.md)

## Team

Final-year project in Computer Science, **UET Mardan**.

<table>
  <tr>
    <td align="center"><a href="https://github.com/MHAMZA293"><img src="https://github.com/MHAMZA293.png?size=120" width="90" alt=""><br><b>Muhammad Hamza</b></a><br><sub>@MHAMZA293</sub></td>
    <td align="center"><a href="https://github.com/thetalhah1"><img src="https://github.com/thetalhah1.png?size=120" width="90" alt=""><br><b>Muhammad Talhah</b></a><br><sub>@thetalhah1</sub></td>
  </tr>
</table>
