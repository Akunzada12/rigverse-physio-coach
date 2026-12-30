"""A physiotherapist who deletes the account must not take the patients' plans and history along."""
import pytest
from conftest import approved_reference
from sqlalchemy import select

from app import models
from app.database import SessionLocal

PW = "correct horse 9"


def make_plan(tc, patient_id, key="mini_squat"):
    ex, ref = approved_reference(tc, key)
    r = tc.post("/api/plans", json={"patient_id": patient_id, "items": [{"exercise_id": ex["id"], "reference_id": ref["id"]}]})
    assert r.status_code == 201, r.text
    return ex, r.json()


def test_therapist_with_patients_is_anonymised_and_history_is_kept(register, new_client):
    tc, tme = register("therapist", name="Dr Leaving", qualifications="DPT")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    ex, plan = make_plan(tc, pme["patient_id"])
    s = pc.post("/api/sessions", json={"plan_id": plan["id"]}).json()
    pc.post(f"/api/sessions/{s['id']}/results", json={"reps": [
        {"exercise_id": ex["id"], "rep_index": 0, "evaluation": "criteria_met", "confidence": 0.9}]})

    assert tc.post("/api/privacy/delete-account", json={"password": "wrong-password"}).status_code == 403
    token = tc.cookies.get("animated_token")
    assert tc.post("/api/privacy/delete-account", json={"password": PW}).status_code == 204

    # login is blocked, also with a token that was issued before
    assert new_client().post("/api/auth/login", json={"email": tme["email"], "password": PW}).status_code == 401
    assert new_client().get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    with SessionLocal() as db:
        u = db.get(models.User, tme["id"])
        assert u.is_active is False and "Leaving" not in u.name and tme["email"] not in u.email
        assert u.therapist.qualifications == "" and u.therapist.therapist_code != tme["therapist_code"]
        assert not db.scalars(select(models.UserPreference).where(models.UserPreference.user_id == u.id)).all()
        code = u.therapist.therapist_code

    # the patient is unlinked, keeps everything and cannot start the paused plan
    assert pc.get("/api/auth/me").json()["linked_therapist"] is None
    dash = pc.get("/api/patient/dashboard").json()
    assert dash["plan"]["id"] == plan["id"] and dash["plan"]["status"] == "paused" and dash["therapist"] is None
    assert len(pc.get("/api/privacy/export").json()["repetition_results"]) == 1
    assert pc.post("/api/sessions", json={"plan_id": plan["id"]}).status_code == 409
    for old in (tme["therapist_code"], code):
        assert pc.post("/api/auth/link-therapist", json={"therapist_code": old}).status_code == 400

    # another physiotherapist can take over, and the email address is free again
    tc2, tme2 = register("therapist")
    assert pc.post("/api/auth/link-therapist", json={"therapist_code": tme2["therapist_code"]}).status_code == 200
    make_plan(tc2, pme["patient_id"])
    register("patient", email=tme["email"])


def test_plan_of_a_patient_who_already_moved_is_not_paused(register):
    tc, tme = register("therapist")
    tc2, tme2 = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    alone, ame = register("patient", therapist_code=tme["therapist_code"])
    make_plan(tc, pme["patient_id"])
    make_plan(tc, ame["patient_id"])
    pc.post("/api/auth/link-therapist", json={"therapist_code": tme2["therapist_code"]})
    alone.post("/api/auth/unlink-therapist")
    # no linked patients any more, but the plans still count
    assert tc.post("/api/privacy/delete-account", json={"password": PW}).status_code == 204
    assert pc.get("/api/patient/dashboard").json()["plan"]["status"] == "active"
    assert pc.get("/api/auth/me").json()["linked_therapist"] is not None
    assert alone.get("/api/patient/dashboard").json()["plan"]["status"] == "paused"


def test_therapist_without_patients_or_plans_is_deleted_completely(register):
    tc, tme = register("therapist")
    approved_reference(tc, "mini_squat")
    assert tc.post("/api/privacy/delete-account", json={"password": PW}).status_code == 204
    with SessionLocal() as db:
        assert db.get(models.User, tme["id"]) is None and db.get(models.Therapist, tme["therapist_id"]) is None


@pytest.mark.parametrize("missing", ["therapist@example.com", "patient@example.com"])
def test_demo_seeding_survives_a_deleted_demo_account(client, missing):
    from app.seed import seed_demo
    with SessionLocal() as db:
        user = db.scalar(select(models.User).where(models.User.email == missing))
        user.email = "gone@example.com"
        db.commit()
        try:
            seed_demo(db)  # used to stop the server from starting (duplicate email)
            assert db.scalar(select(models.User).where(models.User.email == missing)) is None
        finally:
            db.rollback()
            user.email = missing
            db.commit()
