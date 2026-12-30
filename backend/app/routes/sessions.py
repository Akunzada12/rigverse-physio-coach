"""Exercise sessions: start, save per-repetition results, check-ins, finish."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session as DbSession

from .. import models, schemas
from ..database import get_db
from ..deps import get_accessible_patient, get_current_user, require_patient

router = APIRouter(prefix="/api/sessions", tags=["sessions"])
STALE_AFTER = timedelta(hours=6)  # also the longest duration a session can report


def close_stale_sessions(db: DbSession) -> int:
    """A closed tab never reports the end of its session. Mark such sessions as stopped and keep their repetitions.
    The end time stays empty and the duration stays 0, because neither was measured."""
    done = db.execute(update(models.Session)
                      .where(models.Session.status == "in_progress",
                             models.Session.start_time < datetime.now(timezone.utc) - STALE_AFTER)
                      .values(status="stopped").execution_options(synchronize_session=False))
    db.commit()
    return done.rowcount


def _own_session(session_id: int, patient: models.Patient, db: DbSession) -> models.Session:
    s = db.get(models.Session, session_id)
    if not s or s.patient_id != patient.id:
        raise HTTPException(404, "Session not found")
    return s


def session_out(s: models.Session, db: DbSession) -> dict:
    reps = db.scalars(select(models.RepetitionRecord).where(models.RepetitionRecord.session_id == s.id)).all()
    return {"id": s.id, "patient_id": s.patient_id, "plan_id": s.plan_id, "status": s.status,
            "start_time": s.start_time.isoformat(), "end_time": s.end_time.isoformat() if s.end_time else None,
            "duration_seconds": s.duration_seconds, "camera_source": s.camera_source,
            "character": s.character,
            "exercises": [{"exercise_id": r.exercise_id, "target_reps": r.target_reps, "completed_reps": r.repetition_count,
                           "attempted_reps": r.attempted_reps, "correction_count": r.correction_count,
                           "unable_count": r.unable_count, "status": r.status, "skip_reason": r.skip_reason}
                          for r in reps]}


@router.post("", status_code=201)
def start_session(body: schemas.SessionIn, patient: models.Patient = Depends(require_patient),
                  db: DbSession = Depends(get_db)):
    plan = db.get(models.ExercisePlan, body.plan_id)
    if not plan or plan.patient_id != patient.id:
        raise HTTPException(404, "Plan not found")
    if plan.status != "active":
        raise HTTPException(409, "This plan is paused. Please contact your physiotherapist.")
    s = models.Session(patient_id=patient.id, plan_id=plan.id, camera_source=body.camera_source,
                       character=body.character)
    db.add(s)
    db.commit()
    return session_out(s, db)


@router.post("/{session_id}/results")
def save_results(session_id: int, body: schemas.SessionResultsIn, patient: models.Patient = Depends(require_patient),
                 db: DbSession = Depends(get_db)):
    s = _own_session(session_id, patient, db)
    if s.status != "in_progress":
        raise HTTPException(409, "Session already finished")
    plan_exercises = {pe.exercise_id for pe in db.scalars(
        select(models.PlanExercise).where(models.PlanExercise.plan_id == s.plan_id))}
    # idempotent: a retried upload updates rows instead of duplicating them
    existing = {(m.exercise_id, m.rep_index): m for m in db.scalars(
        select(models.MovementResult).where(models.MovementResult.session_id == s.id))}
    for r in body.reps:
        if r.exercise_id not in plan_exercises:
            raise HTTPException(400, "Exercise is not part of this plan")
        row = existing.get((r.exercise_id, r.rep_index))
        if row is None:
            row = models.MovementResult(session_id=s.id, exercise_id=r.exercise_id, rep_index=r.rep_index)
            db.add(row)
            existing[(r.exercise_id, r.rep_index)] = row
        row.evaluation, row.reasons, row.confidence = r.evaluation, r.reasons, r.confidence
        row.dtw_cost, row.peak_value, row.duration_ms = r.dtw_cost, r.peak_value, r.duration_ms
    for sm in body.summaries:
        if sm.exercise_id not in plan_exercises:
            raise HTTPException(400, "Exercise is not part of this plan")
        if sm.completed_reps > sm.attempted_reps:
            raise HTTPException(422, "completed_reps cannot exceed attempted_reps")
        rec = db.scalar(select(models.RepetitionRecord).where(models.RepetitionRecord.session_id == s.id,
                                                              models.RepetitionRecord.exercise_id == sm.exercise_id))
        if not rec:
            rec = models.RepetitionRecord(session_id=s.id, exercise_id=sm.exercise_id)
            db.add(rec)
        rec.target_reps, rec.repetition_count, rec.attempted_reps = sm.target_reps, sm.completed_reps, sm.attempted_reps
        rec.correction_count, rec.unable_count = sm.correction_count, sm.unable_count
        rec.status, rec.skip_reason = sm.status, sm.skip_reason
    db.commit()
    return session_out(s, db)


@router.post("/{session_id}/checkin", status_code=201)
def checkin(session_id: int, body: schemas.CheckinIn, patient: models.Patient = Depends(require_patient),
            db: DbSession = Depends(get_db)):
    s = _own_session(session_id, patient, db)
    c = models.PatientCheckin(patient_id=patient.id, session_id=s.id, stage=body.stage,
                              comfort_response=body.comfort_response, note=body.note,
                              assistance_requested=body.assistance_requested)
    db.add(c)
    db.commit()
    return {"id": c.id, "comfort_response": c.comfort_response, "assistance_requested": c.assistance_requested}


@router.post("/{session_id}/finish")
def finish(session_id: int, body: schemas.SessionFinishIn, patient: models.Patient = Depends(require_patient),
           db: DbSession = Depends(get_db)):
    s = _own_session(session_id, patient, db)
    if s.status == "in_progress":
        s.status, s.duration_seconds, s.end_time = body.status, body.duration_seconds, datetime.now(timezone.utc)
        db.commit()
    return session_out(s, db)


@router.get("/{session_id}")
def get_session(session_id: int, user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    s = db.get(models.Session, session_id)
    if not s:
        raise HTTPException(404, "Session not found")
    get_accessible_patient(s.patient_id, user, db)
    return session_out(s, db)
