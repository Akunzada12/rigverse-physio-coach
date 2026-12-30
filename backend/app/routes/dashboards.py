"""Patient and physiotherapist dashboards."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from .. import models, schemas
from ..database import get_db
from ..deps import get_accessible_patient, get_current_user, require_patient, require_therapist
from .plans import plan_out
from .progress import DataSource, _aware, compute_progress, is_from

router = APIRouter(prefix="/api", tags=["dashboards"])


@router.get("/patient/dashboard")
def patient_dashboard(user: models.User = Depends(get_current_user), patient: models.Patient = Depends(require_patient),
                      db: DbSession = Depends(get_db)):
    plan = db.scalar(select(models.ExercisePlan).where(models.ExercisePlan.patient_id == patient.id,
                                                       models.ExercisePlan.status.in_(["active", "paused"]))
                     .order_by(models.ExercisePlan.id.desc()))
    prog = compute_progress(patient, db, 30)  # totals: real camera only
    recent = compute_progress(patient, db, 30, None)["sessions"]  # a list that labels simulated sessions
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    return {
        "name": user.name,
        "therapist": patient.therapist.user.name if patient.therapist else None,
        "profile": patient.profile_details or {},
        "plan": plan_out(plan) if plan else None,
        "stats": {"sessions_last_7_days": sum(1 for s in prog["sessions"] if _aware(datetime.fromisoformat(s["date"])) >= week_ago),
                  "completed_reps_30_days": prog["totals"]["completed_reps"], "sessions_30_days": prog["totals"]["sessions"]},
        "recent_sessions": recent[-5:][::-1],
    }


@router.put("/patient/profile")
def update_profile(body: schemas.PatientProfileIn, patient: models.Patient = Depends(require_patient),
                   db: DbSession = Depends(get_db)):
    # self-reported context for the physiotherapist; it is not a diagnosis and the AI never uses it to choose exercises
    patient.profile_details = body.model_dump()
    db.commit()
    return patient.profile_details


@router.get("/therapist/dashboard")
def therapist_dashboard(therapist: models.Therapist = Depends(require_therapist), db: DbSession = Depends(get_db)):
    patients = db.scalars(select(models.Patient).where(models.Patient.therapist_id == therapist.id)).all()
    since = datetime.now(timezone.utc) - timedelta(days=14)
    rows = []
    for p in patients:
        plan = db.scalar(select(models.ExercisePlan).where(models.ExercisePlan.patient_id == p.id,
                                                           models.ExercisePlan.status.in_(["active", "paused"]))
                         .order_by(models.ExercisePlan.id.desc()))
        sessions = [s for s in db.scalars(select(models.Session).where(models.Session.patient_id == p.id)
                                          .order_by(models.Session.start_time)) if is_from(s, "camera")]
        last = sessions[-1] if sessions else None
        recent = [s for s in sessions if _aware(s.start_time) >= since]
        flags = [c for c in db.scalars(select(models.PatientCheckin).where(models.PatientCheckin.patient_id == p.id)
                                       .order_by(models.PatientCheckin.created_at.desc()))
                 if _aware(c.created_at) >= since and (c.comfort_response == "pain" or c.assistance_requested)]
        rows.append({
            "patient_id": p.id, "name": p.user.name, "email": p.user.email,
            "rehab_category": (p.profile_details or {}).get("rehab_category", "other"),
            "plan": {"id": plan.id, "name": plan.name, "status": plan.status, "exercises": len(plan.items)} if plan else None,
            "last_session": _aware(last.start_time).isoformat() if last else None,
            "sessions_last_14_days": len(recent),
            "attention": [{"date": _aware(c.created_at).isoformat(), "comfort": c.comfort_response,
                           "assistance_requested": c.assistance_requested, "note": c.note} for c in flags[:3]],
        })
    rows.sort(key=lambda r: (not r["attention"], r["name"]))
    return {"name": therapist.user.name, "therapist_code": therapist.therapist_code, "patients": rows}


@router.get("/therapist/patients/{patient_id}")
def therapist_patient(patient_id: int, data: DataSource = "camera", user: models.User = Depends(get_current_user),
                      therapist: models.Therapist = Depends(require_therapist), db: DbSession = Depends(get_db)):
    p = get_accessible_patient(patient_id, user, db)
    plans = db.scalars(select(models.ExercisePlan).where(models.ExercisePlan.patient_id == p.id)
                       .order_by(models.ExercisePlan.id.desc())).all()
    return {"patient_id": p.id, "name": p.user.name, "email": p.user.email, "profile": p.profile_details or {},
            "plans": [plan_out(pl) for pl in plans], "progress": compute_progress(p, db, 90, data)}
