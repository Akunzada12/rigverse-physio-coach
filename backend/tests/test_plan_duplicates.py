"""Results are stored per exercise, so a plan may contain each exercise only once."""
from conftest import approved_reference


def test_duplicate_exercises_are_rejected_and_both_sides_still_works(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    squat, squat_ref = approved_reference(tc, "mini_squat")
    arm, arm_ref = approved_reference(tc, "shoulder_abduction")
    a = {"exercise_id": squat["id"], "reference_id": squat_ref["id"], "side": "both", "target_repetitions": 4}
    b = {"exercise_id": arm["id"], "reference_id": arm_ref["id"], "side": "both"}

    first = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [a, b]})
    assert first.status_code == 201 and [i["side"] for i in first.json()["items"]] == ["both", "both"]

    for second in (a, {**a, "side": "left"}):
        r = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [a, b, second]})
        assert r.status_code == 400 and "Item 3" in r.json()["detail"] and "already in the plan" in r.json()["detail"]
    r = tc.patch(f"/api/plans/{first.json()['id']}", json={"items": [a, a]})
    assert r.status_code == 400
    # a refused plan changes nothing: the patient keeps the current one
    plans = pc.get(f"/api/plans/{pme['patient_id']}").json()
    assert [(p["id"], p["status"], len(p["items"])) for p in plans] == [(first.json()["id"], "active", 2)]

    s = pc.post("/api/sessions", json={"plan_id": first.json()["id"]}).json()
    reps = [{"exercise_id": squat["id"], "rep_index": i, "evaluation": "criteria_met", "confidence": 0.9} for i in range(4)]
    assert pc.post(f"/api/sessions/{s['id']}/results", json={"reps": reps}).status_code == 200
    assert len(pc.get("/api/privacy/export").json()["repetition_results"]) == 4
