"""Idempotent seeding: shared exercise templates (always) and a demo physiotherapist/patient (SEED_DEMO only)."""
from __future__ import annotations

import logging
import random
from copy import deepcopy
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from ai_engine.reference_learning import build_template_sequence

from . import models
from .config import get_settings
from .exercise_templates import TEMPLATES
from .routes.auth import new_therapist_code
from .security import hash_password

log = logging.getLogger("animated.seed")

DEMO_THERAPIST_EMAIL = "therapist@example.com"
DEMO_PATIENT_EMAIL = "patient@example.com"
DEMO_PLAN_KEYS = ["seated_shoulder_abduction", "seated_knee_extension", "sit_to_stand"]


def seed_templates(db: DbSession) -> None:
    """Create/refresh the shared templates and one generated *sample* reference per template.
    Sample references have approval_status='template': they cannot be used in a plan until a
    physiotherapist approves them (which creates the therapist's own approved copy)."""
    for t in TEMPLATES:
        ex = db.scalar(select(models.Exercise).where(models.Exercise.key == t["key"]))
        if ex is None:
            ex = models.Exercise(key=t["key"], is_template=True)
            db.add(ex)
        if ex.is_template:  # refreshed on upgrade; therapist copies are separate rows and are never touched
            ex.name, ex.name_ur, ex.category, ex.posture = t["name"], t["name_ur"], t["category"], t["posture"]
            ex.instructions, ex.config = deepcopy(t["instructions"]), deepcopy(t["config"])
        db.flush()
        ref = db.scalar(select(models.ExerciseReference).where(models.ExerciseReference.exercise_id == ex.id,
                                                               models.ExerciseReference.approval_status == "template"))
        seq = build_template_sequence(t["config"], "both")
        if ref is None:
            ref = models.ExerciseReference(exercise_id=ex.id, version=0, source="template", approval_status="template",
                                           notes="Generated sample reference. Not therapist-recorded; review before use.")
            ref.measurement = models.ReferenceMeasurement(joint_angles=seq["summary"], sequence_data=seq)
            db.add(ref)
        elif ref.measurement is not None:
            ref.measurement.joint_angles, ref.measurement.sequence_data = seq["summary"], seq
    db.commit()


def _approved_copy(db: DbSession, ex: models.Exercise, therapist: models.Therapist) -> models.ExerciseReference:
    tmpl = db.scalar(select(models.ExerciseReference).where(models.ExerciseReference.exercise_id == ex.id,
                                                            models.ExerciseReference.approval_status == "template"))
    ref = models.ExerciseReference(
        exercise_id=ex.id, recorded_by=therapist.id, version=1, source="template", approval_status="approved",
        approved_by=therapist.id, approved_at=datetime.now(timezone.utc),
        notes="DEMO ONLY: sample reference auto-approved for the demo account. Real references must be recorded and approved by a physiotherapist.")
    ref.measurement = models.ReferenceMeasurement(joint_angles=deepcopy(tmpl.measurement.joint_angles),
                                                  sequence_data=deepcopy(tmpl.measurement.sequence_data))
    db.add(ref)
    db.flush()
    return ref


def seed_demo(db: DbSession) -> None:
    s = get_settings()
    # either one is enough: a demo physiotherapist who deleted the account leaves the demo patient behind
    if db.scalar(select(models.User.id).where(models.User.email.in_([DEMO_THERAPIST_EMAIL, DEMO_PATIENT_EMAIL])).limit(1)):
        return
    pw = hash_password(s.demo_password)
    tu = models.User(name="Dr. Demo Physio", email=DEMO_THERAPIST_EMAIL, password_hash=pw, role="therapist")
    db.add(tu)
    db.flush()
    therapist = models.Therapist(user_id=tu.id, qualifications="Demo account", therapist_code=new_therapist_code(db))
    db.add(therapist)
    pu = models.User(name="Demo Patient", email=DEMO_PATIENT_EMAIL, password_hash=pw, role="patient")
    db.add(pu)
    db.flush()
    db.flush()
    patient = models.Patient(user_id=pu.id, therapist_id=therapist.id,
                             profile_details={"rehab_category": "seated", "functional_notes": "Demo data", "mobility_aid": ""})
    db.add(patient)
    for u in (tu, pu):
        db.add(models.UserPreference(user_id=u.id, language="en", accessibility_settings={}))
    db.add(models.Consent(user_id=pu.id, consent_type="share_with_therapist", granted=True))
    db.flush()

    plan = models.ExercisePlan(patient_id=patient.id, therapist_id=therapist.id, name="Demo seated plan", status="active",
                               notes="Demo plan with sample, unvalidated exercises.")
    exercises = []
    for pos, key in enumerate(DEMO_PLAN_KEYS):
        ex = db.scalar(select(models.Exercise).where(models.Exercise.key == key))
        if not ex:
            continue
        ref = _approved_copy(db, ex, therapist)
        cfg = ex.config
        plan.items.append(models.PlanExercise(
            exercise_id=ex.id, reference_id=ref.id, position=pos, permitted_limits=dict(cfg["limits"]),
            target_repetitions=min(cfg.get("default_reps", 8), 6), side=cfg.get("default_side", "both"),
            rest_seconds=cfg.get("rest_seconds", 20)))
        exercises.append(ex)
    db.add(plan)
    db.flush()

    # A few simulated past sessions so the progress charts are not empty. camera_source='simulated' marks them as such.
    rng = random.Random(42)
    now = datetime.now(timezone.utc)
    for i, days_ago in enumerate([19, 17, 14, 12, 10, 7, 5, 3, 1]):
        start = now - timedelta(days=days_ago, hours=rng.randint(0, 5))
        sess = models.Session(patient_id=patient.id, plan_id=plan.id, start_time=start, end_time=start + timedelta(minutes=9),
                              status="completed", camera_source="simulated", duration_seconds=rng.randint(420, 640))
        db.add(sess)
        db.flush()
        for item, ex in zip(plan.items, exercises):
            skill = min(0.9, 0.45 + i * 0.05)
            met = corr = unable = 0
            lim = item.permitted_limits
            target_peak = (lim["extreme_min"] + lim["extreme_max"]) / 2
            for r in range(item.target_repetitions + 2):
                roll = rng.random()
                if roll < 0.06:
                    ev, reasons = "unable_to_assess", ["low_confidence"]
                    unable += 1
                elif roll < skill:
                    ev, reasons = "criteria_met", []
                    met += 1
                else:
                    ev, reasons = "needs_correction", [rng.choice(["range_low", "shape", "too_fast"])]
                    corr += 1
                db.add(models.MovementResult(
                    session_id=sess.id, exercise_id=ex.id, rep_index=r, evaluation=ev, reasons=reasons,
                    confidence=round(rng.uniform(0.7, 0.98), 2) if ev != "unable_to_assess" else round(rng.uniform(0.3, 0.55), 2),
                    dtw_cost=round(rng.uniform(0.05, 0.3), 3), peak_value=round(target_peak + rng.uniform(-14, 10), 1),
                    duration_ms=rng.randint(3200, 5600)))
            db.add(models.RepetitionRecord(session_id=sess.id, exercise_id=ex.id, target_reps=item.target_repetitions,
                                           repetition_count=min(met, item.target_repetitions), attempted_reps=met + corr + unable,
                                           correction_count=corr, unable_count=unable, status="completed"))
        if i in (2, 6):
            db.add(models.PatientCheckin(patient_id=patient.id, session_id=sess.id, stage="post",
                                         comfort_response="mild_discomfort", note="Slight stiffness", assistance_requested=False))
    db.commit()
    log.warning("Demo accounts created (%s / %s). Disable SEED_DEMO for real use.", DEMO_THERAPIST_EMAIL, DEMO_PATIENT_EMAIL)
