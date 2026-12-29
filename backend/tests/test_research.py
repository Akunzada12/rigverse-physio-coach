"""Research summary: own linked patients only, simulated and real sessions kept apart, no invented numbers."""


def test_summary_separates_simulated_from_camera_sessions(login):
    tc, _ = login("therapist@example.com")
    before = tc.get("/api/research/summary").json()
    assert before["simulated"]["sessions"] >= 9 and before["simulated"]["dtw_cost"]["n"] > 0
    for part in before.values():
        assert part["repetitions"] == part["criteria_met"] + part["needs_correction"] + part["unable_to_assess"]
        assert sum(e["repetitions"] for e in part["exercises"]) == part["repetitions"]

    pc, _ = login("patient@example.com")
    plan = pc.get("/api/patient/dashboard").json()["plan"]
    item = plan["items"][0]
    peak = next(v["extreme"] for k, v in item["reference"]["joint_angles"].items() if k.startswith(item["exercise"]["config"]["primary"]))
    s = pc.post("/api/sessions", json={"plan_id": plan["id"], "camera_source": "webcam"}).json()
    rep = {"exercise_id": item["exercise_id"], "confidence": 0.9, "duration_ms": 5000}
    r = pc.post(f"/api/sessions/{s['id']}/results", json={"summaries": [], "reps": [
        {**rep, "rep_index": 0, "evaluation": "criteria_met", "dtw_cost": 0.1, "peak_value": peak + 4},
        {**rep, "rep_index": 1, "evaluation": "unable_to_assess", "reasons": ["low_confidence"]}]})
    assert r.status_code == 200, r.text
    after = tc.get("/api/research/summary").json()
    assert after["simulated"] == before["simulated"]
    assert after["camera"]["repetitions"] == before["camera"]["repetitions"] + 2
    if before["camera"]["repetitions"] == 0:  # a repetition that could not be seen contributes no measurement
        assert after["camera"]["dtw_cost"] == {"n": 1, "median": 0.1, "q1": 0.1, "q3": 0.1}
        assert after["camera"]["peak_difference_deg"]["median"] == 4.0


def test_summary_is_empty_without_data_and_private(register, login, new_client):
    tc, _ = register("therapist")
    data = tc.get("/api/research/summary").json()
    assert data["camera"]["repetitions"] == 0 and data["camera"]["dtw_cost"] is None and data["simulated"]["sessions"] == 0
    pc, _ = login("patient@example.com")
    assert pc.get("/api/research/summary").status_code == 403
    assert new_client().get("/api/research/summary").status_code == 401


def test_character_choice_is_remembered(login):
    pc, _ = login("patient@example.com")
    pc.put("/api/preferences", json={"language": "en", "accessibility_settings": {"character": "long", "nonsense": 1}})
    assert pc.get("/api/preferences").json()["accessibility_settings"] == {"character": "long"}
