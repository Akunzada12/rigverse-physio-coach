import os
import tempfile
import uuid
from pathlib import Path

# Environment must be set before the app is imported (settings are read at import time).
_TMP = Path(tempfile.mkdtemp(prefix="animated-test-"))
_DIST = _TMP / "dist"
(_DIST / "assets").mkdir(parents=True)
(_DIST / "models").mkdir()
(_DIST / "index.html").write_text("<!doctype html><title>spa</title>")
(_DIST / "assets" / "app.js").write_text("console.log(1)")
(_DIST / "models" / "pose.task").write_bytes(b"\x00\x01")
(_TMP / "secret.txt").write_text("TOP-SECRET")

os.environ.update({
    # Set TEST_DATABASE_URL (e.g. postgresql://user:pw@localhost/animated_test, an EMPTY database) to run the
    # whole suite against PostgreSQL instead of the default throw-away SQLite file.
    "DATABASE_URL": os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_TMP / 'test.db'}",
    "DATA_DIR": str(_TMP / "data"),
    "SEED_DEMO": "true",
    "THERAPIST_INVITE_CODE": "invite-123",
    "BCRYPT_ROUNDS": "4",
    "FRONTEND_DIST": str(_DIST),
    "COOKIE_SECURE": "auto",
})

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.security import login_limiter, register_limiter  # noqa: E402

DEMO_PW = "demo12345"


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:  # runs the lifespan: create tables + seed
        yield c


@pytest.fixture(autouse=True)
def _reset_limiters():
    login_limiter.reset()
    register_limiter.reset()


@pytest.fixture()
def new_client(client):
    def make():
        return TestClient(app)
    return make


def unique_email(prefix="u"):
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


@pytest.fixture()
def register(new_client):
    def _register(role="patient", **extra):
        c = new_client()
        body = {"name": "Test User", "email": unique_email(role), "password": "correct horse 9", "role": role, **extra}
        if role == "therapist":
            body.setdefault("invite_code", "invite-123")
        r = c.post("/api/auth/register", json=body)
        assert r.status_code == 201, r.text
        return c, r.json()
    return _register


@pytest.fixture()
def login(new_client):
    def _login(email, password=DEMO_PW):
        c = new_client()
        r = c.post("/api/auth/login", json={"email": email, "password": password})
        assert r.status_code == 200, r.text
        return c, r.json()
    return _login


def sample_recording(n=60, lo=10.0, hi=90.0, key="shoulder_r"):
    """One smooth up-and-down curve, as the browser recorder would send it."""
    import math
    vals = [round(lo + (hi - lo) * (0.5 - 0.5 * math.cos(2 * math.pi * i / (n - 1))), 2) for i in range(n)]
    return {"angles": {key: vals, "shoulder_l": vals}, "duration_ms": 4000, "n_reps": 3, "fps": 15}


def approved_reference(tc, key):
    """(exercise, the physiotherapist's own approved copy of the sample reference)."""
    ex = next(e for e in tc.get("/api/exercises").json() if e["key"] == key)
    tmpl = next(r for r in tc.get(f"/api/exercises/{ex['id']}/references").json() if r["approval_status"] == "template")
    return ex, tc.post("/api/references/approve", json={"reference_id": tmpl["id"]}).json()
