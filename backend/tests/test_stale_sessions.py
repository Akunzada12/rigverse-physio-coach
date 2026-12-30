"""A closed tab must not leave a session "in progress" forever."""
import time
from datetime import timedelta

from conftest import approved_reference
from fastapi.testclient import TestClient

from app import main, models
from app.database import SessionLocal


def test_old_sessions_are_stopped_and_keep_their_repetitions(register, monkeypatch):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex, ref = approved_reference(tc, "mini_squat")
    plan = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [
        {"exercise_id": ex["id"], "reference_id": ref["id"]}]}).json()

    def start(hours_ago, finish=None):
        sid = pc.post("/api/sessions", json={"plan_id": plan["id"]}).json()["id"]
        rep = {"exercise_id": ex["id"], "rep_index": 0, "evaluation": "criteria_met", "confidence": 0.9}
        assert pc.post(f"/api/sessions/{sid}/results", json={"reps": [rep]}).status_code == 200
        if finish:
            pc.post(f"/api/sessions/{sid}/finish", json={"status": finish, "duration_seconds": 60})
        with SessionLocal() as db:
            db.get(models.Session, sid).start_time = models.utcnow() - timedelta(hours=hours_ago)
            db.commit()
        return sid

    def status(sid):
        return pc.get(f"/api/sessions/{sid}").json()["status"]

    old, recent, done = start(6.1), start(5.9), start(30, "completed")
    with TestClient(main.app):  # a server start cleans up
        assert (status(old), status(recent), status(done)) == ("stopped", "in_progress", "completed")
    row = next(x for x in pc.get(f"/api/progress/{pme['patient_id']}").json()["sessions"] if x["id"] == old)
    assert row["status"] == "stopped" and row["attempted_reps"] == 1 and row["completed_reps"] == 1
    assert pc.get(f"/api/sessions/{old}").json()["end_time"] is None  # not measured, so not invented

    # and so does a server that keeps running
    later = start(7)
    monkeypatch.setattr(main, "CLEANUP_SECONDS", 0.05)
    monkeypatch.setattr(main, "_close_stale_sessions", _skip_first(main._close_stale_sessions))
    with TestClient(main.app):
        deadline = time.monotonic() + 5
        while status(later) != "stopped" and time.monotonic() < deadline:
            time.sleep(0.05)
        assert status(later) == "stopped"


def _skip_first(fn):
    """Leaves out the clean-up at start, so that only the repeated one can do the work."""
    calls = []

    def wrapped():
        calls.append(1)
        if len(calls) > 1:
            fn()
    return wrapped
