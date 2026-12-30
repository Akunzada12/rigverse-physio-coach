"""Research CSV: one row per repetition, own linked patients only, nothing that identifies a person, no formulas."""
import csv
import io

import pytest
from conftest import approved_reference

from app.routes.progress import _csv_safe

URL = "/api/research/repetitions.csv"
COLUMNS = ["participant_id", "session_id", "date", "camera_source", "character", "exercise", "repetition", "result",
           "reasons", "confidence", "dtw_cost", "peak_angle_deg", "duration_ms"]


def read(tc, data=""):
    r = tc.get(URL + data)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    return r, list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))


def practise(tc, pc, pid, ex, ref, reps, **session):
    plan = tc.post("/api/plans", json={"patient_id": pid, "items": [{"exercise_id": ex["id"], "reference_id": ref["id"]}]}).json()
    s = pc.post("/api/sessions", json={"plan_id": plan["id"], **session}).json()
    r = pc.post(f"/api/sessions/{s['id']}/results", json={"reps": [{"exercise_id": ex["id"], "rep_index": i, **x} for i, x in enumerate(reps)]})
    assert r.status_code == 200, r.text
    return s


def test_one_row_per_repetition_without_names(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", name="Zainab Secret", therapist_code=tme["therapist_code"])
    ex, ref = approved_reference(tc, "mini_squat")
    s = practise(tc, pc, pme["patient_id"], ex, ref, [
        {"evaluation": "criteria_met", "confidence": 0.91, "dtw_cost": 0.123, "peak_value": -4.5, "duration_ms": 4100},
        {"evaluation": "needs_correction", "confidence": 0.8, "reasons": ["range_low", "too_fast"]},
        {"evaluation": "unable_to_assess", "confidence": 0.3, "reasons": ["=HYPERLINK(\"http://x\")", "@SUM(A1)"]}],
        camera_source="phone", character="long")
    r, rows = read(tc)
    assert list(rows[0]) == COLUMNS and len(rows) == 3
    assert "attachment" in r.headers["content-disposition"]
    assert "Zainab" not in r.text and pme["email"] not in r.text and tme["email"] not in r.text
    assert rows[0] == {"participant_id": f"P{pme['patient_id']}", "session_id": str(s["id"]), "date": rows[0]["date"],
                       "camera_source": "phone", "character": "long", "exercise": ex["name"], "repetition": "1",
                       "result": "criteria_met", "reasons": "", "confidence": "0.91", "dtw_cost": "0.123",
                       "peak_angle_deg": "-4.5", "duration_ms": "4100"}  # a negative number stays a number
    assert rows[0]["date"].startswith(s["start_time"][:10])
    # what was not measured stays empty
    assert [rows[1][k] for k in ("dtw_cost", "peak_angle_deg", "duration_ms")] == ["", "", ""]
    assert rows[1]["reasons"] == "range_low | too_fast"
    assert rows[2]["reasons"] == "'=HYPERLINK(\"http://x\") | '@SUM(A1)"
    assert [x["repetition"] for x in rows] == ["1", "2", "3"]


def test_formula_in_an_exercise_name_is_neutralised(register):
    tc, tme = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    tmpl = next(e for e in tc.get("/api/exercises").json() if e["key"] == "mini_squat")
    copy = tc.post("/api/exercises/clone", json={"template_id": tmpl["id"], "name": "=1+1 squat"}).json()
    ref = tc.get(f"/api/exercises/{copy['id']}/references").json()[0]
    ref = tc.post("/api/references/approve", json={"reference_id": ref["id"]}).json()
    practise(tc, pc, pme["patient_id"], copy, ref, [{"evaluation": "criteria_met", "confidence": 0.9}])
    _, rows = read(tc)
    assert rows[0]["exercise"] == "'=1+1 squat" and rows[0]["character"] == ""


@pytest.mark.parametrize("text", ["=1", "+1", "-1", "@A1", "\t=1", "\r=1", "\n=1", "  =1"])
def test_every_formula_start_is_escaped(text):
    assert _csv_safe(text) == "'" + text


def test_ordinary_values_are_not_changed():
    assert [_csv_safe(v) for v in ("Mini squat", "", None, -4.5)] == ["Mini squat", "", None, -4.5]


def test_only_own_linked_patients_and_simulated_kept_apart(register, new_client):
    tc, tme = register("therapist")
    other, ome = register("therapist")
    pc, pme = register("patient", therapist_code=tme["therapist_code"])
    oc, opme = register("patient", therapist_code=ome["therapist_code"])
    rep = [{"evaluation": "criteria_met", "confidence": 0.9}]
    ex, ref = approved_reference(tc, "mini_squat")
    real = practise(tc, pc, pme["patient_id"], ex, ref, rep, camera_source="webcam")
    sim = practise(tc, pc, pme["patient_id"], ex, ref, rep * 2, camera_source="simulated")
    ex2, ref2 = approved_reference(other, "mini_squat")
    practise(other, oc, opme["patient_id"], ex2, ref2, rep)

    assert [(x["participant_id"], x["session_id"]) for x in read(tc)[1]] == [(f"P{pme['patient_id']}", str(real["id"]))]
    r, rows = read(tc, "?data=simulated")
    assert {x["session_id"] for x in rows} == {str(sim["id"])} and len(rows) == 2
    assert "simulated" in r.headers["content-disposition"]
    assert tc.get(URL + "?data=all").status_code == 422
    assert {x["participant_id"] for x in read(other)[1]} == {f"P{opme['patient_id']}"}

    pc.post("/api/auth/unlink-therapist")  # consent withdrawn: the rows are gone at once, only the header is left
    r, rows = read(tc)
    assert rows == [] and r.content.decode("utf-8-sig").strip() == ",".join(COLUMNS)
    assert pc.get(URL).status_code == 403
    assert new_client().get(URL).status_code == 401
