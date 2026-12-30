"""End-to-end API workflow: physiotherapist records/approves a reference -> plan -> patient session -> progress."""
from conftest import DEMO_PW, sample_recording

THERAPIST = "therapist@example.com"
PATIENT = "patient@example.com"


def ex_by_key(c, key):
    return next(e for e in c.get("/api/exercises").json() if e["key"] == key)


def test_templates_seeded_and_read_only(login):
    c, _ = login(THERAPIST)
    exs = c.get("/api/exercises").json()
    assert len([e for e in exs if e["is_template"]]) >= 12
    e = ex_by_key(c, "seated_shoulder_abduction")
    assert set(e["config"]["corrections"]) >= {"range_low", "range_high", "shape", "too_fast"}
    assert e["instructions"]["en"] and e["instructions"]["ur"]
    r = c.patch(f"/api/exercises/{e['id']}", json={"name": "Changed name"})
    assert r.status_code == 403  # shared templates cannot be edited


def test_clone_edit_correction_messages_and_ownership(register):
    c, _ = register("therapist")
    other, _ = register("therapist")
    tmpl = ex_by_key(c, "elbow_flexion")
    r = c.post("/api/exercises/clone", json={"template_id": tmpl["id"], "name": "My elbow curl"})
    assert r.status_code == 201
    mine = r.json()
    assert not mine["is_template"] and mine["config"] == tmpl["config"]
    msgs = {"too_fast": {"en": "Slow down, please.", "ur": "آہستہ کریں۔"}, "unknown_code": {"en": "x", "ur": "y"}}
    r = c.patch(f"/api/exercises/{mine['id']}", json={"corrections": msgs, "instructions": {"en": ["Step one"]}})
    assert r.status_code == 200
    body = r.json()
    assert body["config"]["corrections"]["too_fast"]["en"] == "Slow down, please."
    assert "unknown_code" not in body["config"]["corrections"]  # only predefined codes can be customised
    assert body["instructions"]["en"] == ["Step one"]
    # the template itself is untouched
    assert ex_by_key(c, "elbow_flexion")["config"]["corrections"]["too_fast"]["en"] != "Slow down, please."
    # another physiotherapist cannot even see it, let alone edit it (404, not 403, so its id is not confirmed)
    assert other.patch(f"/api/exercises/{mine['id']}", json={"name": "Hijacked"}).status_code == 404


def test_reference_must_be_approved_before_use_in_a_plan(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex = ex_by_key(tc, "seated_shoulder_abduction")

    refs = tc.get(f"/api/exercises/{ex['id']}/references").json()
    template_ref = next(r for r in refs if r["approval_status"] == "template")

    def plan_with(ref_id):
        return tc.post("/api/plans", json={"patient_id": pme["patient_id"], "name": "P",
                                            "items": [{"exercise_id": ex["id"], "reference_id": ref_id,
                                                       "target_repetitions": 5, "side": "both"}]})
    assert plan_with(template_ref["id"]).status_code == 400  # unreviewed sample reference

    # a freshly recorded reference is a draft until the physiotherapist approves it
    rec = tc.post("/api/references/record", json={"exercise_id": ex["id"], "sequence_data": sample_recording()})
    assert rec.status_code == 201 and rec.json()["approval_status"] == "draft"
    draft_id = rec.json()["id"]
    assert plan_with(draft_id).status_code == 400
    assert rec.json()["joint_angles"]["shoulder_r"]["excursion"] > 70  # summary computed server-side

    ap = tc.post("/api/references/approve", json={"reference_id": draft_id, "approve": True})
    assert ap.status_code == 200 and ap.json()["approval_status"] == "approved"
    r = plan_with(draft_id)
    assert r.status_code == 201, r.text
    plan = r.json()
    assert plan["items"][0]["permitted_limits"]["extreme_min"] == ex["config"]["limits"]["extreme_min"]

    # the patient can read the plan and the approved reference curves, nothing more
    plans = pc.get(f"/api/plans/{pme['patient_id']}").json()
    assert plans and plans[0]["id"] == plan["id"]
    assert pc.get(f"/api/references/{draft_id}").status_code == 200
    assert pc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [
        {"exercise_id": ex["id"], "reference_id": draft_id}]}).status_code == 403  # patients cannot prescribe
    assert pc.post("/api/references/approve", json={"reference_id": draft_id}).status_code == 403


def test_approving_template_creates_own_approved_copy_and_limits_are_validated(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex = ex_by_key(tc, "sit_to_stand")
    tmpl = next(r for r in tc.get(f"/api/exercises/{ex['id']}/references").json() if r["approval_status"] == "template")
    ap = tc.post("/api/references/approve", json={"reference_id": tmpl["id"]}).json()
    assert ap["approval_status"] == "approved" and ap["id"] != tmpl["id"]
    item = {"exercise_id": ex["id"], "reference_id": ap["id"], "side": "both"}
    bad = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [{**item, "permitted_limits": {"extreme_min": 170, "extreme_max": 150}}]})
    assert bad.status_code == 400
    one_side = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [{**item, "side": "left"}]})
    assert one_side.status_code == 201  # sit_to_stand allows any side
    ex2 = ex_by_key(tc, "standing_leg_raise")
    t2 = next(r for r in tc.get(f"/api/exercises/{ex2['id']}/references").json() if r["approval_status"] == "template")
    a2 = tc.post("/api/references/approve", json={"reference_id": t2["id"]}).json()
    both = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [{"exercise_id": ex2["id"], "reference_id": a2["id"], "side": "both"}]})
    assert both.status_code == 400  # leg raise supports only a single side


def test_new_plan_archives_the_previous_one(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex = ex_by_key(tc, "mini_squat")
    t = next(r for r in tc.get(f"/api/exercises/{ex['id']}/references").json() if r["approval_status"] == "template")
    a = tc.post("/api/references/approve", json={"reference_id": t["id"]}).json()
    body = {"patient_id": pme["patient_id"], "items": [{"exercise_id": ex["id"], "reference_id": a["id"]}]}
    first = tc.post("/api/plans", json=body).json()
    second = tc.post("/api/plans", json=body).json()
    statuses = {p["id"]: p["status"] for p in tc.get(f"/api/plans/{pme['patient_id']}").json()}
    assert statuses[first["id"]] == "archived" and statuses[second["id"]] == "active"
    # patients only see non-archived plans
    assert [p["id"] for p in pc.get(f"/api/plans/{pme['patient_id']}").json()] == [second["id"]]
    # pausing a plan blocks starting a session
    tc.patch(f"/api/plans/{second['id']}", json={"status": "paused"})
    assert pc.post("/api/sessions", json={"plan_id": second["id"]}).status_code == 409


def test_invalid_recordings_rejected(register):
    tc, _ = register("therapist")
    ex = ex_by_key(tc, "shoulder_abduction")

    def rec(seq):
        return tc.post("/api/references/record", json={"exercise_id": ex["id"], "sequence_data": seq}).status_code
    good = sample_recording()
    assert rec({**good, "angles": {}}) == 422
    assert rec({**good, "angles": {"shoulder_r": [10.0] * 5}}) == 422  # too short
    assert rec({**good, "angles": {"shoulder_r": [10.0] * 30, "shoulder_l": [10.0] * 31}}) == 422  # unequal lengths
    assert rec({**good, "angles": {"shoulder_r": [999.0] * 30}}) == 422  # impossible angles
    assert rec({**good, "angles": {"shoulder_r": ["a"] * 30}}) == 422
    assert rec({**good, "duration_ms": 10}) == 422
    assert rec(good) == 201


def test_access_control_between_therapists_and_patients(register, login):
    tc1, t1 = register("therapist")
    tc2, t2 = register("therapist")
    pc, pme = register("patient", therapist_code=t1["therapist_code"])
    pid = pme["patient_id"]
    assert tc1.get(f"/api/plans/{pid}").status_code == 200
    for url in (f"/api/plans/{pid}", f"/api/progress/{pid}", f"/api/reports/{pid}", f"/api/therapist/patients/{pid}"):
        assert tc2.get(url).status_code == 403, url
    other_patient, pme2 = register("patient")
    assert other_patient.get(f"/api/progress/{pid}").status_code == 403
    assert pc.get(f"/api/progress/{pme2['patient_id']}").status_code == 403
    assert pc.get("/api/therapist/dashboard").status_code == 403
    assert tc1.get("/api/patient/dashboard").status_code == 403
    assert tc2.get("/api/plans/999999").status_code == 404
    anon = login(PATIENT)[0]
    anon.cookies.clear()
    assert anon.get("/api/exercises").status_code == 401


def test_full_session_round_trip_with_demo_accounts(login):
    pc, pme = login(PATIENT)
    tc, _ = login(THERAPIST)
    dash = pc.get("/api/patient/dashboard").json()
    plan = dash["plan"]
    assert plan and len(plan["items"]) == 3 and dash["therapist"] == "Dr. Demo Physio"
    assert plan["items"][0]["reference"]["approval_status"] == "approved"
    before = pc.get(f"/api/progress/{pme['patient_id']}?data=simulated").json()["totals"]

    s = pc.post("/api/sessions", json={"plan_id": plan["id"], "camera_source": "simulated"}).json()
    ex_id = plan["items"][0]["exercise_id"]
    reps = [{"exercise_id": ex_id, "rep_index": i, "evaluation": ev, "reasons": rs, "confidence": 0.9, "peak_value": 88.0,
             "dtw_cost": 0.1, "duration_ms": 4000}
            for i, (ev, rs) in enumerate([("criteria_met", []), ("needs_correction", ["range_low"]),
                                          ("unable_to_assess", ["low_confidence"]), ("criteria_met", [])])]
    summ = [{"exercise_id": ex_id, "target_reps": 2, "completed_reps": 2, "attempted_reps": 4, "correction_count": 1,
             "unable_count": 1, "status": "completed"}]
    r = pc.post(f"/api/sessions/{s['id']}/results", json={"reps": reps, "summaries": summ})
    assert r.status_code == 200 and r.json()["exercises"][0]["completed_reps"] == 2
    # retry is idempotent (no duplicate rows)
    assert pc.post(f"/api/sessions/{s['id']}/results", json={"reps": reps, "summaries": summ}).status_code == 200
    bad = {**summ[0], "completed_reps": 9}
    assert pc.post(f"/api/sessions/{s['id']}/results", json={"reps": [], "summaries": [bad]}).status_code == 422
    # exercises outside the plan are refused
    foreign = ex_by_key(pc, "overhead_reach")["id"]
    assert pc.post(f"/api/sessions/{s['id']}/results", json={"reps": [{**reps[0], "exercise_id": foreign}]}).status_code == 400

    assert pc.post(f"/api/sessions/{s['id']}/checkin", json={"stage": "during", "comfort_response": "pain",
                                                            "note": "sharp", "assistance_requested": True}).status_code == 201
    fin = pc.post(f"/api/sessions/{s['id']}/finish", json={"status": "stopped", "duration_seconds": 120}).json()
    assert fin["status"] == "stopped"
    assert pc.post(f"/api/sessions/{s['id']}/results", json={"reps": reps}).status_code == 409  # finished sessions are closed

    prog = pc.get(f"/api/progress/{pme['patient_id']}?data=simulated").json()
    assert prog["totals"]["sessions"] == before["sessions"] + 1
    assert prog["comfort"]["pain"] >= 1
    ex_row = next(e for e in prog["exercises"] if e["exercise_id"] == ex_id)
    # 'unable to assess' is reported separately and never counted as a failed repetition
    assert ex_row["reps_unable_to_assess"] >= 1 and ex_row["criteria_met_rate"] is not None

    dash_t = tc.get("/api/therapist/dashboard").json()
    row = next(p for p in dash_t["patients"] if p["patient_id"] == pme["patient_id"])
    assert row["attention"] and row["attention"][0]["comfort"] == "pain"
    detail = tc.get(f"/api/therapist/patients/{pme['patient_id']}?data=simulated").json()
    assert detail["plans"] and detail["progress"]["totals"]["sessions"] >= 1


def test_repetitions_of_an_interrupted_session_are_counted(login):
    """The tab was closed mid-exercise: repetitions were saved, but no exercise summary was ever sent."""
    pc, pme = login(PATIENT)
    plan = pc.get("/api/patient/dashboard").json()["plan"]
    url = f"/api/progress/{pme['patient_id']}?data=simulated"
    before = pc.get(url).json()["totals"]["attempted_reps"]
    s = pc.post("/api/sessions", json={"plan_id": plan["id"], "camera_source": "simulated"}).json()
    ex_id = plan["items"][0]["exercise_id"]
    reps = [{"exercise_id": ex_id, "rep_index": i, "evaluation": ev, "reasons": [], "confidence": 0.9, "peak_value": 88.0,
             "dtw_cost": 0.1, "duration_ms": 4000}
            for i, ev in enumerate(["criteria_met", "needs_correction", "unable_to_assess"])]
    assert pc.post(f"/api/sessions/{s['id']}/results", json={"reps": reps, "summaries": []}).status_code == 200

    def row():
        data = pc.get(url).json()
        r = next(x for x in data["sessions"] if x["id"] == s["id"])
        return data["totals"]["attempted_reps"] - before, r["attempted_reps"], r["completed_reps"], r["corrections"], r["unable_to_assess"]

    assert row() == (3, 3, 1, 1, 1)
    # once the summary arrives it is used instead, never added on top
    summ = [{"exercise_id": ex_id, "target_reps": 2, "completed_reps": 1, "attempted_reps": 3, "correction_count": 1,
             "unable_count": 1, "status": "incomplete"}]
    r = pc.post(f"/api/sessions/{s['id']}/results", json={"reps": reps, "summaries": summ})
    assert r.status_code == 200, r.text
    assert row() == (3, 3, 1, 1, 1)


def test_session_isolation_between_patients(register):
    tc, tme = register("therapist")
    p1, m1 = register("patient", therapist_code=tme["therapist_code"])
    p2, m2 = register("patient", therapist_code=tme["therapist_code"])
    ex = ex_by_key(tc, "mini_squat")
    t = next(r for r in tc.get(f"/api/exercises/{ex['id']}/references").json() if r["approval_status"] == "template")
    a = tc.post("/api/references/approve", json={"reference_id": t["id"]}).json()
    plan = tc.post("/api/plans", json={"patient_id": m1["patient_id"], "items": [{"exercise_id": ex["id"], "reference_id": a["id"]}]}).json()
    s = p1.post("/api/sessions", json={"plan_id": plan["id"]}).json()
    assert p2.post("/api/sessions", json={"plan_id": plan["id"]}).status_code == 404  # not their plan
    assert p2.get(f"/api/sessions/{s['id']}").status_code == 403
    assert p2.post(f"/api/sessions/{s['id']}/finish", json={"status": "completed", "duration_seconds": 5}).status_code == 404
    assert p2.post(f"/api/sessions/{s['id']}/checkin", json={"comfort_response": "ok"}).status_code == 404


def test_reports_json_and_csv_injection_guard(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    j = pc.get(f"/api/reports/{pme['patient_id']}").json()
    assert "not a clinical assessment" in j["disclaimer"]
    r = pc.get(f"/api/reports/{pme['patient_id']}?format=csv")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    assert pc.get(f"/api/reports/{pme['patient_id']}?format=xml").status_code == 422
    from app.routes.progress import _csv_safe
    assert _csv_safe("=HYPERLINK(\"x\")").startswith("'") and _csv_safe("Shoulder") == "Shoulder"
    snap = tc.post(f"/api/reports/{pme['patient_id']}")
    assert snap.status_code == 201
    assert len(tc.get(f"/api/reports/{pme['patient_id']}/saved").json()) == 1
    assert pc.post(f"/api/reports/{pme['patient_id']}").status_code == 403  # only physiotherapists save snapshots


def test_preferences_filtered_and_consent_withdrawal_unlinks(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    r = pc.put("/api/preferences", json={"language": "ur", "accessibility_settings": {
        "text_scale": 1.25, "high_contrast": True, "evil": "<script>", "voice_guidance": True, "nested": {"a": 1}}})
    assert r.json()["language"] == "ur"
    assert r.json()["accessibility_settings"] == {"text_scale": 1.25, "high_contrast": True, "voice_guidance": True}
    assert pc.get("/api/preferences").json()["language"] == "ur"
    assert pc.put("/api/preferences", json={"language": "fr"}).status_code == 422
    cons = {c["consent_type"]: c["granted"] for c in pc.get("/api/privacy/consents").json()["current"]}
    assert cons["share_with_therapist"] is True
    assert pc.post("/api/privacy/consents", json={"consent_type": "share_with_therapist", "granted": False}).status_code == 201
    assert pc.get(f"/api/progress/{pme['patient_id']}").status_code == 200  # still their own data
    assert tc.get(f"/api/progress/{pme['patient_id']}").status_code == 403  # physiotherapist lost access
    assert tc.post("/api/privacy/consents", json={"consent_type": "share_with_therapist", "granted": True}).status_code == 400


def test_export_and_account_deletion_cascade(register, new_client):
    from app.database import SessionLocal
    from app import models
    from sqlalchemy import select, func
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex = ex_by_key(tc, "mini_squat")
    t = next(r for r in tc.get(f"/api/exercises/{ex['id']}/references").json() if r["approval_status"] == "template")
    a = tc.post("/api/references/approve", json={"reference_id": t["id"]}).json()
    plan = tc.post("/api/plans", json={"patient_id": pme["patient_id"], "items": [{"exercise_id": ex["id"], "reference_id": a["id"]}]}).json()
    s = pc.post("/api/sessions", json={"plan_id": plan["id"]}).json()
    pc.post(f"/api/sessions/{s['id']}/results", json={"reps": [{"exercise_id": ex["id"], "rep_index": 0, "evaluation": "criteria_met", "confidence": 0.9}]})
    pc.post(f"/api/sessions/{s['id']}/checkin", json={"comfort_response": "ok"})

    exp = pc.get("/api/privacy/export").json()
    assert exp["account"]["email"] == pme["email"] and len(exp["sessions"]) == 1 and len(exp["repetition_results"]) == 1
    assert "password" not in str(exp).lower().replace("passwords", "")

    assert pc.post("/api/privacy/delete-account", json={"password": "wrong-password"}).status_code == 403
    assert pc.post("/api/privacy/delete-account", json={"password": "correct horse 9"}).status_code == 204
    assert pc.get("/api/auth/me").status_code == 401
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(models.Session).where(models.Session.id == s["id"])) == 0
        assert db.scalar(select(func.count()).select_from(models.MovementResult).where(models.MovementResult.session_id == s["id"])) == 0
        assert db.scalar(select(func.count()).select_from(models.PatientCheckin).where(models.PatientCheckin.patient_id == pme["patient_id"])) == 0
        assert db.scalar(select(func.count()).select_from(models.Patient).where(models.Patient.id == pme["patient_id"])) == 0
    assert tc.get(f"/api/progress/{pme['patient_id']}").status_code == 404
