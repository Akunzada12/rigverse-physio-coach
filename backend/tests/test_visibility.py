"""Who may see and use which exercise copies and references (physiotherapist-to-physiotherapist isolation)."""
from conftest import sample_recording


def template(c, key="seated_shoulder_abduction"):
    return next(e for e in c.get("/api/exercises").json() if e["key"] == key and e["is_template"])


def approved_reference(c, exercise_id):
    rec = c.post("/api/references/record", json={"exercise_id": exercise_id, "sequence_data": sample_recording()})
    assert rec.status_code == 201, rec.text
    ap = c.post("/api/references/approve", json={"reference_id": rec.json()["id"], "approve": True})
    assert ap.status_code == 200, ap.text
    return ap.json()


def plan_body(patient_id, exercise_id, reference_id):
    return {"patient_id": patient_id, "name": "P",
            "items": [{"exercise_id": exercise_id, "reference_id": reference_id, "target_repetitions": 5, "side": "both"}]}


def test_a_therapists_copy_is_private_to_that_therapist(register):
    a, _ = register("therapist")
    b, _ = register("therapist")
    mine = a.post("/api/exercises/clone", json={"template_id": template(a)["id"], "name": "A's version"}).json()

    assert mine["id"] in [e["id"] for e in a.get("/api/exercises").json()]
    assert mine["id"] not in [e["id"] for e in b.get("/api/exercises").json()]
    assert b.get(f"/api/exercises/{mine['id']}").status_code == 404
    assert b.get(f"/api/exercises/{mine['id']}/references").status_code == 404
    assert b.post("/api/exercises/clone", json={"template_id": mine["id"], "name": "stolen"}).status_code == 404
    rec = b.post("/api/references/record", json={"exercise_id": mine["id"], "sequence_data": sample_recording()})
    assert rec.status_code == 404
    # shared templates stay visible to everybody
    assert template(b)["id"] == template(a)["id"]


def test_patients_see_templates_and_exercises_of_their_own_plans_only(register):
    a, ame = register("therapist")
    p1, p1me = register("patient", therapist_code=ame["therapist_code"])
    p2, _ = register("patient")
    mine = a.post("/api/exercises/clone", json={"template_id": template(a)["id"], "name": "A's version"}).json()
    ref = next(r for r in a.get(f"/api/exercises/{mine['id']}/references").json() if r["approval_status"] == "template")
    ref = a.post("/api/references/approve", json={"reference_id": ref["id"]}).json()
    r = a.post("/api/plans", json=plan_body(p1me["patient_id"], mine["id"], ref["id"]))
    assert r.status_code == 201, r.text

    assert mine["id"] in [e["id"] for e in p1.get("/api/exercises").json()]
    assert p1.get(f"/api/exercises/{mine['id']}").status_code == 200
    assert mine["id"] not in [e["id"] for e in p2.get("/api/exercises").json()]
    assert p2.get(f"/api/exercises/{mine['id']}").status_code == 404
    assert p2.get(f"/api/references/{ref['id']}").status_code == 403


def test_a_reference_approved_by_another_therapist_cannot_be_used_or_listed(register):
    a, _ = register("therapist")
    b, bme = register("therapist")
    pb, pbme = register("patient", therapist_code=bme["therapist_code"])
    ex = template(a)
    theirs = approved_reference(a, ex["id"])

    assert theirs["id"] in [r["id"] for r in a.get(f"/api/exercises/{ex['id']}/references").json()]
    assert theirs["id"] not in [r["id"] for r in b.get(f"/api/exercises/{ex['id']}/references").json()]
    assert b.get(f"/api/references/{theirs['id']}").status_code == 403
    r = b.post("/api/plans", json=plan_body(pbme["patient_id"], ex["id"], theirs["id"]))
    assert r.status_code == 400 and "you approved yourself" in r.json()["detail"]

    # the same exercise with a reference B approved themselves works
    mine = approved_reference(b, ex["id"])
    assert b.post("/api/plans", json=plan_body(pbme["patient_id"], ex["id"], mine["id"])).status_code == 201


def test_plan_cannot_use_another_therapists_private_exercise_copy(register):
    a, _ = register("therapist")
    b, bme = register("therapist")
    pb, pbme = register("patient", therapist_code=bme["therapist_code"])
    mine = a.post("/api/exercises/clone", json={"template_id": template(a)["id"], "name": "A's version"}).json()
    ref = next(r for r in a.get(f"/api/exercises/{mine['id']}/references").json() if r["approval_status"] == "template")
    ref = a.post("/api/references/approve", json={"reference_id": ref["id"]}).json()
    r = b.post("/api/plans", json=plan_body(pbme["patient_id"], mine["id"], ref["id"]))
    assert r.status_code == 400
