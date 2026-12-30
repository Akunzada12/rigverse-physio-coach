"""Physiotherapist-approved exercise plans."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session as DbSession

from .. import models, schemas
from ..database import get_db
from ..deps import get_accessible_patient, get_current_user, require_therapist
from .exercises import reference_out, reference_usable_by, visible_exercise

router = APIRouter(prefix="/api/plans", tags=["plans"])


def item_out(it: models.PlanExercise, with_sequence: bool = False) -> dict:
    ex = it.exercise
    return {
        "id": it.id, "position": it.position, "exercise_id": ex.id, "reference_id": it.reference_id,
        "exercise": {"id": ex.id, "key": ex.key, "name": ex.name, "name_ur": ex.name_ur, "category": ex.category,
                     "posture": ex.posture, "instructions": ex.instructions, "config": ex.config},
        "reference": reference_out(it.reference, with_sequence).model_dump(mode="json") if it.reference else None,
        "target_repetitions": it.target_repetitions, "side": it.side, "permitted_limits": it.permitted_limits,
        "tolerance": it.tolerance, "asymmetry_tol": it.asymmetry_tol, "rest_seconds": it.rest_seconds, "note": it.note,
    }


def plan_out(plan: models.ExercisePlan, with_sequence: bool = False) -> dict:
    return {"id": plan.id, "patient_id": plan.patient_id, "therapist_id": plan.therapist_id, "name": plan.name,
            "status": plan.status, "notes": plan.notes, "created_at": plan.created_at.isoformat(),
            "items": [item_out(i, with_sequence) for i in plan.items]}


def _build_items(items: list[schemas.PlanItemIn], therapist: models.Therapist, db: DbSession) -> list[models.PlanExercise]:
    out = []
    used: set[int] = set()
    for pos, it in enumerate(items):
        if it.exercise_id in used:  # results are saved per exercise: a second copy would overwrite the first
            raise HTTPException(400, f"Item {pos + 1}: this exercise is already in the plan. Add each exercise only once")
        used.add(it.exercise_id)
        ex = db.get(models.Exercise, it.exercise_id)
        ref = db.get(models.ExerciseReference, it.reference_id)
        if not ex or not ref or ref.exercise_id != ex.id:
            raise HTTPException(400, f"Item {pos + 1}: reference does not belong to the exercise")
        try:
            visible_exercise(ex.id, therapist.user, db)
        except HTTPException:
            raise HTTPException(400, f"Item {pos + 1}: this exercise is not available to you") from None
        if ref.approval_status != "approved":
            raise HTTPException(400, f"Item {pos + 1}: the reference must be approved by a physiotherapist first")
        if ref.approved_by != therapist.id:
            raise HTTPException(400, f"Item {pos + 1}: only a reference you approved yourself can be used in your plan")
        allowed = ex.config.get("allowed_sides", ["both", "left", "right"])
        if it.side not in allowed:
            raise HTTPException(400, f"Item {pos + 1}: side '{it.side}' is not supported for this exercise")
        limits = dict(ex.config.get("limits", {}))
        limits.update({k: v for k, v in it.permitted_limits.items() if k in ("extreme_min", "extreme_max")})
        if limits.get("extreme_min") is not None and limits.get("extreme_max") is not None \
                and limits["extreme_min"] >= limits["extreme_max"]:
            raise HTTPException(400, f"Item {pos + 1}: extreme_min must be below extreme_max")
        out.append(models.PlanExercise(
            exercise_id=ex.id, reference_id=ref.id, position=pos, permitted_limits=limits,
            target_repetitions=it.target_repetitions, side=it.side, tolerance=it.tolerance,
            asymmetry_tol=it.asymmetry_tol, rest_seconds=it.rest_seconds, note=it.note))
    return out


@router.post("", status_code=201)
def create_plan(body: schemas.PlanIn, user: models.User = Depends(get_current_user),
                therapist: models.Therapist = Depends(require_therapist), db: DbSession = Depends(get_db)):
    patient = get_accessible_patient(body.patient_id, user, db)
    # one active plan at a time: older active plans are archived, never silently edited
    db.execute(update(models.ExercisePlan).where(models.ExercisePlan.patient_id == patient.id,
                                                 models.ExercisePlan.status.in_(["active", "paused"]))
               .values(status="archived"))
    plan = models.ExercisePlan(patient_id=patient.id, therapist_id=therapist.id, name=body.name, notes=body.notes,
                               status="active")
    plan.items = _build_items(body.items, therapist, db)
    db.add(plan)
    db.commit()
    return plan_out(plan)


@router.get("/detail/{plan_id}")
def plan_detail(plan_id: int, user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    plan = db.get(models.ExercisePlan, plan_id)
    if not plan:
        raise HTTPException(404, "Plan not found")
    get_accessible_patient(plan.patient_id, user, db)
    return plan_out(plan, with_sequence=True)


@router.get("/{patient_id}")
def patient_plans(patient_id: int, user: models.User = Depends(get_current_user), db: DbSession = Depends(get_db)):
    patient = get_accessible_patient(patient_id, user, db)
    plans = db.scalars(select(models.ExercisePlan).where(models.ExercisePlan.patient_id == patient.id)
                       .order_by(models.ExercisePlan.id.desc())).all()
    if user.role == "patient":
        plans = [p for p in plans if p.status != "archived"]
    return [plan_out(p) for p in plans]


@router.patch("/{plan_id}")
def patch_plan(plan_id: int, body: schemas.PlanPatchIn, user: models.User = Depends(get_current_user),
               therapist: models.Therapist = Depends(require_therapist), db: DbSession = Depends(get_db)):
    plan = db.get(models.ExercisePlan, plan_id)
    if not plan:
        raise HTTPException(404, "Plan not found")
    get_accessible_patient(plan.patient_id, user, db)
    if body.status is not None:
        plan.status = body.status
    if body.name is not None:
        plan.name = body.name
    if body.notes is not None:
        plan.notes = body.notes
    if body.items is not None:
        plan.items = _build_items(body.items, therapist, db)
    db.commit()
    return plan_out(plan)
