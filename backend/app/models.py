"""Database tables (SQLAlchemy 2.0). 15 tables; the first 14 follow the ANIMATED architecture
document, `consents` supports the privacy module."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20))  # patient | therapist
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    patient: Mapped["Patient | None"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")
    therapist: Mapped["Therapist | None"] = relationship(back_populates="user", uselist=False, cascade="all, delete-orphan")


class Therapist(Base):
    __tablename__ = "physiotherapists"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    qualifications: Mapped[str] = mapped_column(String(255), default="")
    therapist_code: Mapped[str] = mapped_column(String(16), unique=True, index=True)

    user: Mapped[User] = relationship(back_populates="therapist")
    patients: Mapped[list["Patient"]] = relationship(back_populates="therapist")


class Patient(Base):
    __tablename__ = "patients"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    therapist_id: Mapped[int | None] = mapped_column(ForeignKey("physiotherapists.id", ondelete="SET NULL"), nullable=True)
    # rehab_category, functional_notes, mobility_aid ... (self-reported, NOT a diagnosis)
    profile_details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="patient")
    therapist: Mapped[Therapist | None] = relationship(back_populates="patients")


class Exercise(Base):
    __tablename__ = "exercises"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160))
    name_ur: Mapped[str] = mapped_column(String(160), default="")
    category: Mapped[str] = mapped_column(String(32))  # upper_body | lower_body | seated
    posture: Mapped[str] = mapped_column(String(16))  # standing | seated
    instructions: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # {"en": [...], "ur": [...]}
    config: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # tracked joints, limits, demo, corrections
    is_template: Mapped[bool] = mapped_column(Boolean, default=True)
    # owner of a customised copy; NULL for shared templates
    created_by: Mapped[int | None] = mapped_column(ForeignKey("physiotherapists.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ExerciseReference(Base):
    __tablename__ = "exercise_references"
    id: Mapped[int] = mapped_column(primary_key=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id", ondelete="CASCADE"), index=True)
    recorded_by: Mapped[int | None] = mapped_column(ForeignKey("physiotherapists.id", ondelete="SET NULL"), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    source: Mapped[str] = mapped_column(String(16), default="recorded")  # template | recorded
    # draft | approved | rejected | template (template = generated sample, not therapist-reviewed)
    approval_status: Mapped[str] = mapped_column(String(16), default="draft")
    approved_by: Mapped[int | None] = mapped_column(ForeignKey("physiotherapists.id", ondelete="SET NULL"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    measurement: Mapped["ReferenceMeasurement | None"] = relationship(
        back_populates="reference", uselist=False, cascade="all, delete-orphan"
    )


class ReferenceMeasurement(Base):
    __tablename__ = "reference_measurements"
    id: Mapped[int] = mapped_column(primary_key=True)
    reference_id: Mapped[int] = mapped_column(ForeignKey("exercise_references.id", ondelete="CASCADE"), unique=True)
    joint_angles: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # per-joint summary (rest/peak/min/max)
    sequence_data: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # time-normalised angle curves

    reference: Mapped[ExerciseReference] = relationship(back_populates="measurement")


class ExercisePlan(Base):
    __tablename__ = "exercise_plans"
    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    therapist_id: Mapped[int] = mapped_column(ForeignKey("physiotherapists.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(160), default="Home exercise plan")
    status: Mapped[str] = mapped_column(String(16), default="active")  # active | paused | archived
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    items: Mapped[list["PlanExercise"]] = relationship(
        back_populates="plan", cascade="all, delete-orphan", order_by="PlanExercise.position"
    )


class PlanExercise(Base):
    __tablename__ = "plan_exercises"
    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("exercise_plans.id", ondelete="CASCADE"), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id"))
    reference_id: Mapped[int] = mapped_column(ForeignKey("exercise_references.id"))
    position: Mapped[int] = mapped_column(Integer, default=0)
    # {"extreme_min": float, "extreme_max": float}  -> allowed range for the peak/trough of the primary angle
    permitted_limits: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    target_repetitions: Mapped[int] = mapped_column(Integer, default=8)
    side: Mapped[str] = mapped_column(String(8), default="both")  # both | left | right
    tolerance: Mapped[float | None] = mapped_column(Float, nullable=True)  # shape tolerance override
    asymmetry_tol: Mapped[float | None] = mapped_column(Float, nullable=True)  # degrees, None = use default
    rest_seconds: Mapped[int] = mapped_column(Integer, default=20)
    note: Mapped[str] = mapped_column(Text, default="")

    plan: Mapped[ExercisePlan] = relationship(back_populates="items")
    exercise: Mapped[Exercise] = relationship()
    reference: Mapped[ExerciseReference] = relationship()


class Session(Base):
    __tablename__ = "sessions"
    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    plan_id: Mapped[int | None] = mapped_column(ForeignKey("exercise_plans.id", ondelete="SET NULL"), nullable=True)
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    end_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="in_progress")  # in_progress | completed | stopped
    camera_source: Mapped[str] = mapped_column(String(32), default="webcam")  # webcam | phone | simulated
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    # standard | long | short; NULL = not recorded (sessions from before this column existed). See upgrade.py
    character: Mapped[str | None] = mapped_column(String(16), nullable=True)


class MovementResult(Base):
    """One row per evaluated repetition."""
    __tablename__ = "movement_results"
    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id"))
    rep_index: Mapped[int] = mapped_column(Integer, default=0)
    evaluation: Mapped[str] = mapped_column(String(24))  # criteria_met | needs_correction | unable_to_assess
    reasons: Mapped[list[str]] = mapped_column(JSON, default=list)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    dtw_cost: Mapped[float | None] = mapped_column(Float, nullable=True)
    peak_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RepetitionRecord(Base):
    __tablename__ = "repetition_records"
    __table_args__ = (UniqueConstraint("session_id", "exercise_id", name="uq_rep_session_exercise"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id"))
    target_reps: Mapped[int] = mapped_column(Integer, default=0)
    repetition_count: Mapped[int] = mapped_column(Integer, default=0)  # reps that met the criteria
    attempted_reps: Mapped[int] = mapped_column(Integer, default=0)
    correction_count: Mapped[int] = mapped_column(Integer, default=0)
    unable_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), default="completed")  # completed | incomplete | skipped
    skip_reason: Mapped[str] = mapped_column(String(160), default="")


class ProgressReport(Base):
    __tablename__ = "progress_reports"
    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    report_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    report_data: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class PatientCheckin(Base):
    __tablename__ = "patient_checkins"
    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id", ondelete="CASCADE"), index=True)
    session_id: Mapped[int | None] = mapped_column(ForeignKey("sessions.id", ondelete="SET NULL"), nullable=True)
    stage: Mapped[str] = mapped_column(String(8), default="during")  # pre | during | post
    comfort_response: Mapped[str] = mapped_column(String(24))  # ok | mild_discomfort | pain
    note: Mapped[str] = mapped_column(String(500), default="")
    assistance_requested: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class UserPreference(Base):
    __tablename__ = "user_preferences"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    language: Mapped[str] = mapped_column(String(8), default="en")
    accessibility_settings: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class Consent(Base):
    __tablename__ = "consents"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    consent_type: Mapped[str] = mapped_column(String(40))  # data_processing | share_with_therapist
    granted: Mapped[bool] = mapped_column(Boolean)
    policy_version: Mapped[str] = mapped_column(String(16), default="1.0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
