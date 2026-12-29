"""Exercise library and therapist-recorded references."""
from __future__ import annotations

import math
import secrets
from copy import deepcopy
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session as DbSession

from ai_engine.reference_learning import summarize_sequences

from .. import models, schemas
from ..database import get_db
from ..deps import get_current_user, require_therapist

router = APIRouter(prefix="/api", tags=["exercises"])


def reference_out(ref: models.ExerciseReference, with_sequence: bool = False) -> schemas.ReferenceOut:
    m = ref.measurement
    return schemas.ReferenceOut(
        id=ref.id, exercise_id=ref.exercise_id, version=ref.version, source=ref.source,
        approval_status=ref.approval_status, approved_at=ref.approved_at, notes=ref.notes,
        created_at=ref.created_at, joint_angles=m.joint_angles if m else {},
        sequence_data=m.sequence_data if (m and with_sequence) else None)


def validate_sequence(seq: dict) -> dict:
    """Reject malformed recordings: expects {"angles": {key: [numbers]}, "duration_ms": n, ...}."""
    angles = seq.get("angles")
    if not isinstance(angles, dict) or not angles or len(angles) > 12:
        raise HTTPException(422, "sequence_data.angles must contain 1-12 joint curves")
    lengths = set()
    for key, vals in angles.items():
        if not isinstance(vals, list) or not (20 <= len(vals) <= 400):
            raise HTTPException(422, f"Curve '{key}' must have 20-400 samples")
        if not all(isinstance(v, (int, float)) and math.isfinite(v) and 0 <= v <= 360 for v in vals):
            raise HTTPException(422, f"Curve '{key}' contains invalid angles")
        lengths.add(len(vals))
    if len(lengths) != 1:
        raise HTTPException(422, "All curves must have the same length")
    dur = seq.get("duration_ms", 0)
    if not isinstance(dur, (int, float)) or not (500 <= dur <= 60000):
        raise HTTPException(422, "duration_ms must be between 500 and 60000")
    keep = {"n": len(next(iter(angles.values()))), "angles": angles, "duration_ms": int(dur),
            "n_reps": int(seq.get("n_reps", 1)), "fps": seq.get("fps"), "source": "recorded",
            "direction": seq.get("direction")}
    keep["summary"] = summarize_sequences(keep)
    return keep


def _visible_exercise_clause(user: models.User):
    """Exercises a user may see: shared templates, plus (therapist) their own copies or (patient) the
    exercises used in their own plans. Another therapist's customised copies stay private to them."""
    if user.role == "therapist" and user.therapist:
        return or_(models.Exercise.is_template.is_(True), models.Exercise.created_by == user.therapist.id)
    patient_id = user.patient.id if user.patient else -1
    in_my_plans = select(models.PlanExercise.exercise_id).join(models.ExercisePlan).where(
        models.ExercisePlan.patient_id == patient_id)
    return or_(models.Exercise.is_template.is_(True), models.Exercise.id.in_(in_my_plans))


def visible_exercise(exercise_id: int, user: models.User, db: DbSession) -> models.Exercise:
    """404 (not 403) for exercises the user may not see, so ids of other people's copies are not revealed."""
    ex = db.scalar(select(models.Exercise).where(models.Exercise.id == exercise_id, _visible_exercise_clause(user)))
    if not ex:
        raise HTTPException(404, "Exercise not found")
    return ex


def reference_usable_by(ref: models.ExerciseReference, therapist: models.Therapist) -> bool:
    """A therapist may see/use shared sample references and references they recorded or approved themselves."""
    return ref.approval_status == "template" or ref.recorded_by == therapist.id or ref.approved_by == therapist.id


@router.get("/exercises", response_model=list[schemas.ExerciseOut])
def list_exercises(user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    return db.scalars(select(models.Exercise).where(_visible_exercise_clause(user)).order_by(models.Exercise.id)).all()


@router.get("/exercises/{exercise_id}", response_model=schemas.ExerciseOut)
def get_exercise(exercise_id: int, user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    return visible_exercise(exercise_id, user, db)


@router.post("/exercises/clone", response_model=schemas.ExerciseOut, status_code=201)
def clone_exercise(body: schemas.ExerciseCloneIn, therapist: models.Therapist = Depends(require_therapist),
                   db: DbSession = Depends(get_db)):
    """Customise a template (e.g. edit instructions or correction messages) without changing it for others."""
    src = visible_exercise(body.template_id, therapist.user, db)
    base_key = src.key.split("__")[0]
    key = f"{base_key}__{secrets.token_hex(3)}"
    ex = models.Exercise(key=key, name=body.name, name_ur=body.name_ur or src.name_ur, category=src.category,
                         posture=src.posture, instructions=deepcopy(src.instructions), config=deepcopy(src.config),
                         is_template=False, created_by=therapist.id)
    db.add(ex)
    db.flush()
    tmpl = db.scalar(select(models.ExerciseReference).where(models.ExerciseReference.exercise_id == src.id,
                                                            models.ExerciseReference.approval_status == "template"))
    if tmpl and tmpl.measurement:
        ref = models.ExerciseReference(exercise_id=ex.id, version=1, source="template", approval_status="template",
                                       notes="Copied sample reference")
        ref.measurement = models.ReferenceMeasurement(joint_angles=deepcopy(tmpl.measurement.joint_angles),
                                                      sequence_data=deepcopy(tmpl.measurement.sequence_data))
        db.add(ref)
    db.commit()
    return ex


@router.patch("/exercises/{exercise_id}", response_model=schemas.ExerciseOut)
def patch_exercise(exercise_id: int, body: schemas.ExercisePatchIn,
                   therapist: models.Therapist = Depends(require_therapist), db: DbSession = Depends(get_db)):
    ex = visible_exercise(exercise_id, therapist.user, db)
    if ex.is_template:
        raise HTTPException(403, "Shared templates are read-only. Customise a copy first.")
    if ex.created_by != therapist.id:
        raise HTTPException(403, "You can only edit exercises you created")
    if body.name is not None:
        ex.name = body.name
    if body.name_ur is not None:
        ex.name_ur = body.name_ur
    if body.instructions is not None:
        ex.instructions = {k: [s[:300] for s in v][:12] for k, v in body.instructions.items() if k in ("en", "ur")}
    if body.corrections is not None:
        cfg = deepcopy(ex.config)
        allowed = set(cfg.get("corrections", {}))
        for code, msgs in body.corrections.items():
            if code in allowed:
                cfg["corrections"][code] = {lang: msgs.get(lang, "")[:300] for lang in ("en", "ur")}
        ex.config = cfg
    db.commit()
    return ex


@router.get("/exercises/{exercise_id}/references", response_model=list[schemas.ReferenceOut])
def list_references(exercise_id: int, therapist: models.Therapist = Depends(require_therapist),
                    db: DbSession = Depends(get_db)):
    visible_exercise(exercise_id, therapist.user, db)
    rows = db.scalars(select(models.ExerciseReference).where(models.ExerciseReference.exercise_id == exercise_id)
                      .order_by(models.ExerciseReference.version.desc())).all()
    # drafts, rejected recordings and references approved by other physiotherapists are not shown
    return [reference_out(r) for r in rows if reference_usable_by(r, therapist)]


@router.post("/references/record", response_model=schemas.ReferenceOut, status_code=201)
def record_reference(body: schemas.ReferenceIn, therapist: models.Therapist = Depends(require_therapist),
                     db: DbSession = Depends(get_db)):
    ex = visible_exercise(body.exercise_id, therapist.user, db)
    seq = validate_sequence(body.sequence_data)
    version = (db.scalar(select(func.max(models.ExerciseReference.version))
                         .where(models.ExerciseReference.exercise_id == ex.id)) or 0) + 1
    ref = models.ExerciseReference(exercise_id=ex.id, recorded_by=therapist.id, version=version, source="recorded",
                                   approval_status="draft", notes=body.notes)
    ref.measurement = models.ReferenceMeasurement(joint_angles=seq["summary"], sequence_data=seq)
    db.add(ref)
    db.commit()
    return reference_out(ref, with_sequence=True)


@router.post("/references/approve", response_model=schemas.ReferenceOut)
def approve_reference(body: schemas.ReferenceApproveIn, therapist: models.Therapist = Depends(require_therapist),
                      db: DbSession = Depends(get_db)):
    """The physiotherapist (never the AI) approves a reference. Approving a shared sample reference
    creates your own approved copy."""
    ref = db.get(models.ExerciseReference, body.reference_id)
    if not ref:
        raise HTTPException(404, "Reference not found")
    if ref.approval_status == "template":
        if not body.approve:
            raise HTTPException(400, "Nothing to reject")
        version = (db.scalar(select(func.max(models.ExerciseReference.version))
                             .where(models.ExerciseReference.exercise_id == ref.exercise_id)) or 0) + 1
        new = models.ExerciseReference(exercise_id=ref.exercise_id, recorded_by=therapist.id, version=version,
                                       source="template", approval_status="approved", approved_by=therapist.id,
                                       approved_at=datetime.now(timezone.utc), notes="Sample reference reviewed and approved")
        new.measurement = models.ReferenceMeasurement(joint_angles=deepcopy(ref.measurement.joint_angles),
                                                      sequence_data=deepcopy(ref.measurement.sequence_data))
        db.add(new)
        db.commit()
        return reference_out(new, with_sequence=True)
    if ref.recorded_by != therapist.id:
        raise HTTPException(403, "Only the physiotherapist who recorded this reference can review it")
    ref.approval_status = "approved" if body.approve else "rejected"
    ref.approved_by = therapist.id if body.approve else None
    ref.approved_at = datetime.now(timezone.utc) if body.approve else None
    db.commit()
    return reference_out(ref, with_sequence=True)


@router.get("/references/{reference_id}", response_model=schemas.ReferenceOut)
def get_reference(reference_id: int, user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    ref = db.get(models.ExerciseReference, reference_id)
    if not ref:
        raise HTTPException(404, "Reference not found")
    if user.role == "therapist":
        if not reference_usable_by(ref, user.therapist):
            raise HTTPException(403, "Not allowed")
    else:  # patients may only load references used in one of their own plans
        used = db.scalar(select(models.PlanExercise.id).join(models.ExercisePlan)
                         .where(models.PlanExercise.reference_id == ref.id,
                                models.ExercisePlan.patient_id == (user.patient.id if user.patient else -1)))
        if not used:
            raise HTTPException(403, "Not allowed")
    return reference_out(ref, with_sequence=True)
