"""Totals and reports show real camera data; simulated sessions appear only when they are asked for."""
from conftest import approved_reference


def test_simulated_sessions_are_never_mixed_into_totals_or_reports(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    pid = pme["patient_id"]
    ex, ref = approved_reference(tc, "mini_squat")
    plan = tc.post("/api/plans", json={"patient_id": pid, "items": [{"exercise_id": ex["id"], "reference_id": ref["id"]}]}).json()

    def run(source, n, comfort):
        sid = pc.post("/api/sessions", json={"plan_id": plan["id"], "camera_source": source}).json()["id"]
        pc.post(f"/api/sessions/{sid}/results", json={"reps": [
            {"exercise_id": ex["id"], "rep_index": i, "evaluation": "criteria_met", "confidence": 0.9} for i in range(n)]})
        pc.post(f"/api/sessions/{sid}/checkin", json={"stage": "post", "comfort_response": comfort})
        pc.post(f"/api/sessions/{sid}/finish", json={"status": "completed", "duration_seconds": 60})
        return sid

    run("simulated", 5, "mild_discomfort")
    # with demo data only, the default view is empty instead of pretending there are results
    assert pc.get(f"/api/progress/{pid}").json()["totals"]["sessions"] == 0
    assert tc.get("/api/therapist/dashboard").json()["patients"][0]["last_session"] is None
    web, phone = run("webcam", 2, "ok"), run("phone", 1, "ok")

    for c, url in ((pc, f"/api/progress/{pid}"), (pc, f"/api/reports/{pid}")):
        real, sim = c.get(url).json(), c.get(f"{url}?data=simulated").json()
        assert (real["data_source"], real["totals"]["sessions"], real["totals"]["completed_reps"]) == ("camera", 2, 3)
        assert (sim["data_source"], sim["totals"]["sessions"], sim["totals"]["completed_reps"]) == ("simulated", 1, 5)
        assert {s["id"] for s in real["sessions"]} == {web, phone}
        assert real["exercises"][0]["reps_met"] == 3 and real["weekly"][0]["completed_reps"] == 3
        assert real["comfort"] == {"ok": 2, "mild_discomfort": 0, "pain": 0} and sim["comfort"]["mild_discomfort"] == 1
        assert len(real["recent_checkins"]) == 2
    assert pc.get(f"/api/progress/{pid}?data=all").status_code == 422

    real_csv, sim_csv = pc.get(f"/api/reports/{pid}?format=csv"), pc.get(f"/api/reports/{pid}?format=csv&data=simulated")
    assert "simulated" not in real_csv.text and ",simulated," in sim_csv.text and ",webcam," not in sim_csv.text
    assert "simulated" in sim_csv.headers["content-disposition"]

    detail = f"/api/therapist/patients/{pid}"
    assert tc.get(detail).json()["progress"]["totals"]["completed_reps"] == 3
    assert tc.get(f"{detail}?data=simulated").json()["progress"]["totals"]["completed_reps"] == 5
    assert tc.get("/api/therapist/dashboard").json()["patients"][0]["sessions_last_14_days"] == 2
    tc.post(f"/api/reports/{pid}")
    tc.post(f"/api/reports/{pid}?data=simulated")
    saved = {r["data_source"]: r["totals"]["completed_reps"] for r in tc.get(f"/api/reports/{pid}/saved").json()}
    assert saved == {"camera": 3, "simulated": 5}

    dash = pc.get("/api/patient/dashboard").json()
    assert dash["stats"] == {"sessions_last_7_days": 2, "completed_reps_30_days": 3, "sessions_30_days": 2}
    assert sorted(s["camera_source"] for s in dash["recent_sessions"]) == ["phone", "simulated", "webcam"]  # labelled list
