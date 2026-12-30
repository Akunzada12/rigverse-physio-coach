"""The cartoon character is stored with a session and exported; sessions from before that stay empty."""
import csv
import io

from conftest import approved_reference
from sqlalchemy import create_engine, inspect, text

from app.database import Base
from app.upgrade import add_missing_columns


def test_character_is_saved_and_exported(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex, ref = approved_reference(tc, "mini_squat")
    plan = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [
        {"exercise_id": ex["id"], "reference_id": ref["id"]}]}).json()
    chosen = ["standard", "long", "short", None]
    ids = {}
    for c in chosen:
        r = pc.post("/api/sessions", json={"plan_id": plan["id"], **({"character": c} if c else {})})
        assert r.status_code == 201 and r.json()["character"] == c
        ids[r.json()["id"]] = c
    assert pc.post("/api/sessions", json={"plan_id": plan["id"], "character": "robot"}).status_code == 422

    assert {s["id"]: s["character"] for s in pc.get("/api/privacy/export").json()["sessions"]} == ids
    url = f"/api/reports/{pme['patient_id']}"
    assert {s["id"]: s["character"] for s in pc.get(url).json()["sessions"]} == ids
    rows = csv.DictReader(io.StringIO(pc.get(f"{url}?format=csv").text.split("\r\n\r\n")[0]))
    assert {int(r["session_id"]): r["character"] or None for r in rows} == ids


def test_upgrade_adds_the_column_and_keeps_old_sessions(tmp_path):
    eng = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    Base.metadata.create_all(eng)
    with eng.begin() as c:  # the table as earlier versions made it
        c.execute(text("ALTER TABLE sessions DROP COLUMN character"))
        c.execute(text("INSERT INTO sessions (id, patient_id, start_time, status, camera_source, duration_seconds) "
                       "VALUES (7, 1, '2026-01-02 03:04:05', 'completed', 'webcam', 60)"))
        before = dict(c.execute(text("SELECT * FROM sessions")).mappings().one())
    Base.metadata.create_all(eng)
    assert "character" not in {c["name"] for c in inspect(eng).get_columns("sessions")}  # create_all does not do it

    assert add_missing_columns(eng) == ["sessions.character"]
    assert add_missing_columns(eng) == []  # every later start changes nothing
    with eng.connect() as c:
        assert dict(c.execute(text("SELECT * FROM sessions")).mappings().one()) == {**before, "character": None}
    eng.dispose()
