"""Read-only summary and CSV export of stored repetition results for the research page.

It only reads what sessions already saved for the physiotherapist's own linked patients; it stores nothing and
changes nothing. Real-camera and simulated sessions are never mixed: simulated ones are not evidence about people.
"""
from __future__ import annotations

import csv
import io
from collections import defaultdict
from statistics import median, quantiles

from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from .. import models
from ..database import get_db
from ..deps import require_therapist
from .progress import DataSource, _aware, _csv_safe, is_from

router = APIRouter(prefix="/api", tags=["research"])


def _spread(values: list[float], digits: int) -> dict | None:
    """Sample size, median and middle half. None when nothing was measured."""
    if not values:
        return None
    q1, _, q3 = quantiles(values, n=4, method="inclusive") if len(values) > 1 else (values[0],) * 3
    return {"n": len(values), "median": round(median(values), digits), "q1": round(q1, digits), "q3": round(q3, digits)}


def _reference(ref: models.ExerciseReference | None, primary: str) -> tuple[float | None, float | None]:
    """(peak angle, duration in ms) of the approved reference."""
    m = ref.measurement if ref else None
    if not m:
        return None, None
    peaks = [v["extreme"] for k, v in (m.joint_angles or {}).items() if k.startswith(primary) and "extreme" in v]
    return (sum(peaks) / len(peaks) if peaks else None), (m.sequence_data or {}).get("duration_ms")


def _summary(rows: list[dict]) -> dict:
    count = {k: sum(1 for r in rows if r["evaluation"] == k) for k in ("criteria_met", "needs_correction", "unable_to_assess")}
    seen = [r for r in rows if r["evaluation"] != "unable_to_assess"]
    return {
        "repetitions": len(rows), **count,
        "dtw_cost": _spread([r["dtw"] for r in seen if r["dtw"] is not None], 3),
        "peak_difference_deg": _spread([abs(r["peak"] - r["ref_peak"]) for r in seen
                                        if r["peak"] is not None and r["ref_peak"] is not None], 1),
        "duration_ratio": _spread([r["ms"] / r["ref_ms"] for r in seen if r["ms"] and r["ref_ms"]], 2),
    }


@router.get("/research/summary")
def research_summary(therapist: models.Therapist = Depends(require_therapist), db: DbSession = Depends(get_db)):
    found = db.execute(
        select(models.MovementResult, models.Session)
        .join(models.Session, models.Session.id == models.MovementResult.session_id)
        .join(models.Patient, models.Patient.id == models.Session.patient_id)
        .where(models.Patient.therapist_id == therapist.id)).all()
    exercises = {e.id: e for e in db.scalars(select(models.Exercise).where(
        models.Exercise.id.in_({m.exercise_id for m, _ in found})))} if found else {}
    refs: dict[tuple[int, int], tuple[float | None, float | None]] = {}
    if found:
        for item in db.scalars(select(models.PlanExercise).where(models.PlanExercise.plan_id.in_({s.plan_id for _, s in found}))):
            ex = exercises.get(item.exercise_id)
            if ex:
                refs[(item.plan_id, item.exercise_id)] = _reference(item.reference, ex.config["primary"])

    rows: dict[str, list[dict]] = {"camera": [], "simulated": []}
    sessions: dict[str, set[int]] = defaultdict(set)
    patients: dict[str, set[int]] = defaultdict(set)
    for m, s in found:
        source = "simulated" if s.camera_source == "simulated" else "camera"
        ref_peak, ref_ms = refs.get((s.plan_id, m.exercise_id), (None, None))
        rows[source].append({"exercise_id": m.exercise_id, "evaluation": m.evaluation, "dtw": m.dtw_cost,
                             "peak": m.peak_value, "ms": m.duration_ms, "ref_peak": ref_peak, "ref_ms": ref_ms})
        sessions[source].add(s.id)
        patients[source].add(s.patient_id)

    out = {}
    for source, rs in rows.items():
        by_ex: dict[int, list[dict]] = defaultdict(list)
        for r in rs:
            by_ex[r["exercise_id"]].append(r)
        out[source] = {
            "sessions": len(sessions[source]), "patients": len(patients[source]), **_summary(rs),
            "exercises": sorted(({"exercise_id": i, "name": exercises[i].name, "name_ur": exercises[i].name_ur, **_summary(x)}
                                 for i, x in by_ex.items() if i in exercises), key=lambda e: e["name"]),
        }
    return out


@router.get("/research/repetitions.csv")
def repetitions_csv(data: DataSource = "camera", therapist: models.Therapist = Depends(require_therapist),
                    db: DbSession = Depends(get_db)):
    """One row per repetition. Participants appear as a number only; values that were not measured stay empty."""
    found = db.execute(
        select(models.MovementResult, models.Session, models.Exercise.name)
        .join(models.Session, models.Session.id == models.MovementResult.session_id)
        .join(models.Patient, models.Patient.id == models.Session.patient_id)
        .join(models.Exercise, models.Exercise.id == models.MovementResult.exercise_id)
        .where(models.Patient.therapist_id == therapist.id)
        .order_by(models.Session.patient_id, models.Session.id, models.MovementResult.exercise_id,
                  models.MovementResult.rep_index)).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["participant_id", "session_id", "date", "camera_source", "character", "exercise", "repetition", "result",
                "reasons", "confidence", "dtw_cost", "peak_angle_deg", "duration_ms"])
    for m, s, exercise in found:
        if is_from(s, data):
            w.writerow([f"P{s.patient_id}", s.id, _aware(s.start_time).isoformat(), s.camera_source, s.character,
                        _csv_safe(exercise), m.rep_index + 1, m.evaluation,
                        " | ".join(_csv_safe(str(r)) for r in m.reasons or []),  # sent by the browser, so not trusted
                        m.confidence, m.dtw_cost, m.peak_value, m.duration_ms])
    name = f"rigverse-repetitions{'-simulated' if data == 'simulated' else ''}.csv"
    # utf-8-sig: without the mark, Excel shows Urdu exercise names as broken characters
    return Response(buf.getvalue().encode("utf-8-sig"), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
