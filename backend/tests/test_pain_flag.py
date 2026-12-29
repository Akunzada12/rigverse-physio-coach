"""A patient who reports pain before starting must still reach the physiotherapist's attention list."""
from conftest import sample_recording


def test_pre_session_pain_report_is_flagged_for_the_therapist(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex = next(e for e in tc.get("/api/exercises").json() if e["key"] == "seated_shoulder_abduction")
    rec = tc.post("/api/references/record", json={"exercise_id": ex["id"], "sequence_data": sample_recording()}).json()
    tc.post("/api/references/approve", json={"reference_id": rec["id"], "approve": True})
    plan = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [
        {"exercise_id": ex["id"], "reference_id": rec["id"], "target_repetitions": 5, "side": "both"}]}).json()

    def attention():
        row = next(p for p in tc.get("/api/therapist/dashboard").json()["patients"] if p["patient_id"] == pme["patient_id"])
        return row["attention"]
    assert attention() == []

    # exactly what the app sends when the patient answers "I have pain" on the setup screen
    s = pc.post("/api/sessions", json={"plan_id": plan["id"], "camera_source": "webcam"})
    assert s.status_code == 201, s.text
    sid = s.json()["id"]
    assert pc.post(f"/api/sessions/{sid}/checkin", json={"stage": "pre", "comfort_response": "pain",
                                                         "assistance_requested": True}).status_code == 201
    assert pc.post(f"/api/sessions/{sid}/finish", json={"status": "stopped", "duration_seconds": 0}).status_code == 200

    flagged = attention()
    assert len(flagged) == 1 and flagged[0]["comfort"] == "pain" and flagged[0]["assistance_requested"] is True
