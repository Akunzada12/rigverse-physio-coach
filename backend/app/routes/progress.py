"""Progress dashboard data and downloadable reports."""
from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from .. import models
from ..database import get_db
from ..deps import get_accessible_patient, get_current_user, require_therapist

router = APIRouter(prefix="/api", tags=["progress"])
DataSource = Literal["camera", "simulated"]  # real cameras (webcam or phone) or the demo camera: never added together


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _week(dt: datetime) -> str:
    y, w, _ = _aware(dt).isocalendar()
    return f"{y}-W{w:02d}"


def is_from(session: models.Session, source: DataSource) -> bool:
    return (session.camera_source == "simulated") == (source == "simulated")


def compute_progress(patient: models.Patient, db: DbSession, days: int = 90, source: DataSource | None = "camera") -> dict:
    """`source=None` returns both kinds; only for lists that label every session, never for totals."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    every = db.scalars(select(models.Session).where(models.Session.patient_id == patient.id)
                       .order_by(models.Session.start_time)).all()
    other_source = {s.id for s in every if source and not is_from(s, source)}
    sessions = [s for s in every if s.id not in other_source and _aware(s.start_time) >= since]
    ids = [s.id for s in sessions]
    records = db.scalars(select(models.RepetitionRecord).where(models.RepetitionRecord.session_id.in_(ids))).all() if ids else []
    results = db.scalars(select(models.MovementResult).where(models.MovementResult.session_id.in_(ids))).all() if ids else []
    ex_names = {e.id: e for e in db.scalars(select(models.Exercise))}
    sess_by_id = {s.id: s for s in sessions}

    per_session: dict[int, dict] = {s.id: {"completed": 0, "attempted": 0, "corrections": 0, "unable": 0} for s in sessions}
    for r in records:
        d = per_session[r.session_id]
        d["completed"] += r.repetition_count
        d["attempted"] += r.attempted_reps
        d["corrections"] += r.correction_count
        d["unable"] += r.unable_count
    # an exercise that was cut off (closed tab, flat battery) has saved repetitions but no summary: count those instead
    summarised = {(r.session_id, r.exercise_id) for r in records}
    column = {"criteria_met": "completed", "needs_correction": "corrections"}
    for r in results:
        if (r.session_id, r.exercise_id) not in summarised:
            d = per_session[r.session_id]
            d["attempted"] += 1
            d[column.get(r.evaluation, "unable")] += 1

    weekly: dict[str, dict] = defaultdict(lambda: {"sessions": 0, "completed_reps": 0, "attempted_reps": 0})
    for s in sessions:
        w = weekly[_week(s.start_time)]
        w["sessions"] += 1
        w["completed_reps"] += per_session[s.id]["completed"]
        w["attempted_reps"] += per_session[s.id]["attempted"]

    per_ex: dict[int, dict] = {}
    for r in results:
        e = per_ex.setdefault(r.exercise_id, {"met": 0, "corr": 0, "unable": 0, "peaks": defaultdict(list), "sessions": set()})
        e["sessions"].add(r.session_id)
        if r.evaluation == "criteria_met":
            e["met"] += 1
        elif r.evaluation == "needs_correction":
            e["corr"] += 1
        else:
            e["unable"] += 1
        if r.peak_value is not None and r.evaluation != "unable_to_assess":
            e["peaks"][_aware(sess_by_id[r.session_id].start_time).date().isoformat()].append(r.peak_value)

    exercises = []
    for ex_id, e in per_ex.items():
        ex = ex_names.get(ex_id)
        assessed = e["met"] + e["corr"]
        total = assessed + e["unable"]
        exercises.append({
            "exercise_id": ex_id, "name": ex.name if ex else f"#{ex_id}", "name_ur": ex.name_ur if ex else "",
            "sessions": len(e["sessions"]), "reps_met": e["met"], "reps_needing_correction": e["corr"],
            "reps_unable_to_assess": e["unable"],
            # rate among reps the system could actually assess: "unable to assess" is never counted as a failure
            "criteria_met_rate": round(e["met"] / assessed, 3) if assessed else None,
            "unable_rate": round(e["unable"] / total, 3) if total else None,
            "peak_trend": [{"date": d, "avg_peak": round(sum(v) / len(v), 1)} for d, v in sorted(e["peaks"].items())],
        })
    exercises.sort(key=lambda x: x["name"])

    checkins = [c for c in db.scalars(select(models.PatientCheckin).where(models.PatientCheckin.patient_id == patient.id)
                                      .order_by(models.PatientCheckin.created_at.desc()))
                if c.session_id not in other_source]
    comfort = {"ok": 0, "mild_discomfort": 0, "pain": 0}
    for c in checkins:
        if _aware(c.created_at) >= since and c.comfort_response in comfort:
            comfort[c.comfort_response] += 1

    sessions_out = [{"id": s.id, "date": _aware(s.start_time).isoformat(), "status": s.status,
                     "duration_seconds": s.duration_seconds, "camera_source": s.camera_source, "character": s.character,
                     "completed_reps": per_session[s.id]["completed"], "attempted_reps": per_session[s.id]["attempted"],
                     "corrections": per_session[s.id]["corrections"], "unable_to_assess": per_session[s.id]["unable"]}
                    for s in sessions]
    return {
        "patient_id": patient.id, "window_days": days, "data_source": source,
        "totals": {"sessions": len(sessions),
                   "completed_sessions": sum(1 for s in sessions if s.status == "completed"),
                   "completed_reps": sum(v["completed"] for v in per_session.values()),
                   "attempted_reps": sum(v["attempted"] for v in per_session.values()),
                   "total_minutes": round(sum(s.duration_seconds for s in sessions) / 60, 1)},
        "sessions": sessions_out,
        "weekly": [{"week": k, **v} for k, v in sorted(weekly.items())],
        "exercises": exercises,
        "comfort": comfort,
        "recent_checkins": [{"date": _aware(c.created_at).isoformat(), "stage": c.stage, "comfort": c.comfort_response,
                             "note": c.note, "assistance_requested": c.assistance_requested} for c in checkins[:10]],
    }


def _csv_safe(v):
    """Text that a spreadsheet could run as a formula gets a leading apostrophe. Numbers are left alone."""
    if isinstance(v, str) and (v[:1] in ("\t", "\r", "\n") or v.lstrip()[:1] in ("=", "+", "-", "@")):
        return "'" + v
    return v


@router.get("/progress/{patient_id}")
def progress(patient_id: int, days: int = Query(90, ge=7, le=365), data: DataSource = "camera",
             user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    return compute_progress(get_accessible_patient(patient_id, user, db), db, days, data)


@router.get("/reports/{patient_id}")
def report(patient_id: int, format: str = Query("json", pattern="^(json|csv)$"), days: int = Query(90, ge=7, le=365),
           source: DataSource = Query("camera", alias="data"), user: models.User = Depends(get_current_user),
           db: DbSession = Depends(get_db)):
    patient = get_accessible_patient(patient_id, user, db)
    data = compute_progress(patient, db, days, source)
    data["patient_name"] = patient.user.name
    data["generated_at"] = datetime.now(timezone.utc).isoformat()
    data["disclaimer"] = ("Generated by an exercise-assistance tool. It reports repetitions against therapist-approved "
                          "references and is not a clinical assessment.")
    if format == "json":
        return data
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["session_id", "date", "status", "duration_seconds", "camera", "character", "completed_reps",
                "attempted_reps", "corrections", "unable_to_assess"])
    for s in data["sessions"]:
        w.writerow([s["id"], s["date"], s["status"], s["duration_seconds"], s["camera_source"], s["character"],
                    s["completed_reps"], s["attempted_reps"], s["corrections"], s["unable_to_assess"]])
    w.writerow([])
    w.writerow(["exercise", "sessions", "reps_met", "reps_needing_correction", "reps_unable_to_assess",
                "criteria_met_rate", "unable_rate"])
    for e in data["exercises"]:
        w.writerow([_csv_safe(e["name"]), e["sessions"], e["reps_met"], e["reps_needing_correction"],
                    e["reps_unable_to_assess"], e["criteria_met_rate"], e["unable_rate"]])
    name = f"animated-report-{patient.id}{'-simulated' if source == 'simulated' else ''}.csv"
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.post("/reports/{patient_id}", status_code=201)
def save_report(patient_id: int, days: int = Query(90, ge=7, le=365), data: DataSource = "camera",
                user: models.User = Depends(get_current_user), therapist: models.Therapist = Depends(require_therapist), db: DbSession = Depends(get_db)):
    """Keep a dated snapshot so a physiotherapist can compare progress between reviews."""
    patient = get_accessible_patient(patient_id, user, db)
    row = models.ProgressReport(patient_id=patient.id, report_data=compute_progress(patient, db, days, data))
    db.add(row)
    db.commit()
    return {"id": row.id, "report_date": _aware(row.report_date).isoformat()}


@router.get("/reports/{patient_id}/saved")
def saved_reports(patient_id: int, user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    patient = get_accessible_patient(patient_id, user, db)
    rows = db.scalars(select(models.ProgressReport).where(models.ProgressReport.patient_id == patient.id)
                      .order_by(models.ProgressReport.report_date.desc()).limit(20)).all()
    return [{"id": r.id, "report_date": _aware(r.report_date).isoformat(), "totals": r.report_data.get("totals", {}),
             "data_source": r.report_data.get("data_source")}  # None: saved before simulated data was kept apart
            for r in rows]
