"""Privacy: consents, data export, account deletion, language/accessibility preferences."""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DbSession

from .. import models, schemas
from ..database import get_db
from ..deps import COOKIE_NAME, get_current_user
from ..security import verify_password

router = APIRouter(prefix="/api", tags=["privacy"])


class DeleteMeIn(BaseModel):
    password: str


def _pref(user: models.User, db: DbSession) -> models.UserPreference:
    pref = db.scalar(select(models.UserPreference).where(models.UserPreference.user_id == user.id))
    if not pref:
        pref = models.UserPreference(user_id=user.id, language="en", accessibility_settings={})
        db.add(pref)
        db.flush()
    return pref


@router.get("/preferences")
def get_preferences(user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    p = _pref(user, db)
    db.commit()
    return {"language": p.language, "accessibility_settings": p.accessibility_settings or {}}


@router.put("/preferences")
def put_preferences(body: schemas.PreferencesIn, user: models.User = Depends(get_current_user),
                    db: DbSession = Depends(get_db)):
    allowed = {"text_scale", "high_contrast", "reduce_motion", "voice_guidance", "captions", "voice_commands",
               "camera_view", "model_quality", "camera_device_id", "character"}
    p = _pref(user, db)
    p.language = body.language
    p.accessibility_settings = {k: v for k, v in body.accessibility_settings.items()
                                if k in allowed and isinstance(v, (bool, int, float, str)) and len(str(v)) <= 80}
    db.commit()
    return {"language": p.language, "accessibility_settings": p.accessibility_settings}


@router.get("/privacy/consents")
def consents(user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    rows = db.scalars(select(models.Consent).where(models.Consent.user_id == user.id)
                      .order_by(models.Consent.id)).all()
    latest: dict[str, dict] = {}
    for r in rows:  # last entry per type wins; earlier ones remain as the audit trail
        latest[r.consent_type] = {"consent_type": r.consent_type, "granted": r.granted, "policy_version": r.policy_version,
                                  "date": r.created_at.isoformat()}
    return {"current": list(latest.values()), "history_count": len(rows)}


@router.post("/privacy/consents", status_code=201)
def set_consent(body: schemas.ConsentIn, user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    if body.consent_type == "share_with_therapist" and user.role != "patient":
        raise HTTPException(400, "Only patients can change this consent")
    if body.consent_type == "share_with_therapist" and not body.granted and user.patient:
        user.patient.therapist_id = None  # withdrawing consent unlinks the physiotherapist
    db.add(models.Consent(user_id=user.id, consent_type=body.consent_type, granted=body.granted))
    db.commit()
    return {"consent_type": body.consent_type, "granted": body.granted}


@router.get("/privacy/export")
def export_my_data(user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    out: dict = {"account": {"name": user.name, "email": user.email, "role": user.role,
                             "created_at": user.created_at.isoformat()}}
    pref = db.scalar(select(models.UserPreference).where(models.UserPreference.user_id == user.id))
    out["preferences"] = {"language": pref.language, "accessibility_settings": pref.accessibility_settings} if pref else {}
    out["consents"] = [{"type": c.consent_type, "granted": c.granted, "policy_version": c.policy_version,
                        "date": c.created_at.isoformat()}
                       for c in db.scalars(select(models.Consent).where(models.Consent.user_id == user.id))]
    if user.patient:
        pid = user.patient.id
        out["profile"] = user.patient.profile_details or {}
        out["sessions"] = [{"id": s.id, "start": s.start_time.isoformat(), "status": s.status,
                            "duration_seconds": s.duration_seconds, "camera_source": s.camera_source,
                            "character": s.character}
                           for s in db.scalars(select(models.Session).where(models.Session.patient_id == pid))]
        sids = [s["id"] for s in out["sessions"]]
        if sids:
            out["repetition_results"] = [{"session_id": m.session_id, "exercise_id": m.exercise_id, "rep": m.rep_index,
                                          "evaluation": m.evaluation, "reasons": m.reasons, "confidence": m.confidence,
                                          "peak_value": m.peak_value}
                                         for m in db.scalars(select(models.MovementResult)
                                                             .where(models.MovementResult.session_id.in_(sids)))]
        out["checkins"] = [{"stage": c.stage, "comfort": c.comfort_response, "note": c.note,
                            "assistance_requested": c.assistance_requested, "date": c.created_at.isoformat()}
                           for c in db.scalars(select(models.PatientCheckin).where(models.PatientCheckin.patient_id == pid))]
        out["plans"] = [{"id": p.id, "name": p.name, "status": p.status, "exercises": len(p.items)}
                        for p in db.scalars(select(models.ExercisePlan).where(models.ExercisePlan.patient_id == pid))]
    if user.therapist:
        out["therapist_code"] = user.therapist.therapist_code
        out["references_recorded"] = [{"id": r.id, "exercise_id": r.exercise_id, "version": r.version,
                                       "status": r.approval_status}
                                      for r in db.scalars(select(models.ExerciseReference)
                                                          .where(models.ExerciseReference.recorded_by == user.therapist.id))]
    out["note"] = "Raw camera video is never uploaded or stored by RigVerse; only joint-angle results are kept."
    return out


def _retire_therapist(user: models.User, db: DbSession) -> bool:
    """Deactivate and anonymise a physiotherapist who has patients or plans. Deleting the row would cascade to the
    plans, which belong to the patients' history. Returns False when nothing depends on the account."""
    therapist = user.therapist
    linked = db.scalars(select(models.Patient).where(models.Patient.therapist_id == therapist.id)).all()
    has_plans = db.scalar(select(models.ExercisePlan.id).where(models.ExercisePlan.therapist_id == therapist.id).limit(1))
    if not linked and has_plans is None:
        return False
    linked_ids = {p.id for p in linked}
    for p in linked:
        p.therapist_id = None
        db.add(models.Consent(user_id=p.user_id, consent_type="share_with_therapist", granted=False))
    # Nobody supervises these plans any more. A patient who already moved to another physiotherapist is not affected.
    for plan, patient in db.execute(select(models.ExercisePlan, models.Patient)
                                    .join(models.Patient, models.Patient.id == models.ExercisePlan.patient_id)
                                    .where(models.ExercisePlan.status == "active")):
        if patient.id in linked_ids or (plan.therapist_id == therapist.id and patient.therapist_id is None):
            plan.status = "paused"
    user.is_active = False
    user.name = "Deleted physiotherapist"
    user.email = f"deleted-{user.id}-{secrets.token_hex(4)}@deleted.invalid"  # the column is unique and required
    user.password_hash = "!"  # matches no password
    therapist.qualifications = ""
    therapist.therapist_code = f"del-{secrets.token_hex(6)}"  # codes are compared in capitals, so this never matches
    for table in (models.UserPreference, models.Consent):
        db.execute(delete(table).where(table.user_id == user.id))
    return True


@router.post("/privacy/delete-account", status_code=204)
def delete_account(body: DeleteMeIn, response: Response, user: models.User = Depends(get_current_user),
                   db: DbSession = Depends(get_db)):
    """Permanently deletes the account and all of its exercise history. A physiotherapist with patients or plans is
    deactivated and anonymised instead, so that the patients keep their history."""
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(403, "Password is incorrect")
    if not (user.therapist and _retire_therapist(user, db)):
        db.delete(user)
    db.commit()
    response.delete_cookie(COOKIE_NAME, path="/")
