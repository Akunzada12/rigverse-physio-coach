from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


def _bytes_ok(v: str) -> str:
    if len(v.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 bytes")
    return v


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8)
    role: Literal["patient", "therapist"] = "patient"
    invite_code: str | None = None  # required for therapist accounts
    therapist_code: str | None = None  # optional for patients: links them to a physiotherapist
    qualifications: str = Field(default="", max_length=255)

    check_password_bytes = field_validator("password")(_bytes_ok)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: str
    role: str


class MeOut(UserOut):
    patient_id: int | None = None
    therapist_id: int | None = None
    therapist_code: str | None = None
    linked_therapist: str | None = None


class LinkTherapistIn(BaseModel):
    therapist_code: str = Field(min_length=3, max_length=16)


class PatientProfileIn(BaseModel):
    rehab_category: Literal["upper_body", "lower_body", "seated", "other"] = "other"
    functional_notes: str = Field(default="", max_length=1000)
    mobility_aid: str = Field(default="", max_length=120)


class ExerciseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    key: str
    name: str
    name_ur: str
    category: str
    posture: str
    instructions: dict[str, Any]
    config: dict[str, Any]
    is_template: bool


class ExerciseCloneIn(BaseModel):
    template_id: int
    name: str = Field(min_length=3, max_length=160)
    name_ur: str = Field(default="", max_length=160)


class ExercisePatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=160)
    name_ur: str | None = Field(default=None, max_length=160)
    instructions: dict[str, list[str]] | None = None
    corrections: dict[str, dict[str, str]] | None = None  # predefined, therapist-approved messages


class ReferenceIn(BaseModel):
    exercise_id: int
    sequence_data: dict[str, Any]
    notes: str = Field(default="", max_length=1000)


class ReferenceApproveIn(BaseModel):
    reference_id: int
    approve: bool = True


class ReferenceOut(BaseModel):
    id: int
    exercise_id: int
    version: int
    source: str
    approval_status: str
    approved_at: datetime | None = None
    notes: str
    created_at: datetime
    joint_angles: dict[str, Any] = {}
    sequence_data: dict[str, Any] | None = None


class PlanItemIn(BaseModel):
    exercise_id: int
    reference_id: int
    target_repetitions: int = Field(default=8, ge=1, le=30)
    side: Literal["both", "left", "right"] = "both"
    permitted_limits: dict[str, float] = {}
    tolerance: float | None = Field(default=None, ge=0.05, le=1.0)
    asymmetry_tol: float | None = Field(default=None, ge=0, le=90)
    rest_seconds: int = Field(default=20, ge=0, le=300)
    note: str = Field(default="", max_length=500)


class PlanIn(BaseModel):
    patient_id: int
    name: str = Field(default="Home exercise plan", max_length=160)
    notes: str = Field(default="", max_length=1000)
    items: list[PlanItemIn] = Field(min_length=1, max_length=20)


class PlanPatchIn(BaseModel):
    status: Literal["active", "paused", "archived"] | None = None
    name: str | None = Field(default=None, max_length=160)
    notes: str | None = Field(default=None, max_length=1000)
    items: list[PlanItemIn] | None = Field(default=None, min_length=1, max_length=20)


class SessionIn(BaseModel):
    plan_id: int
    camera_source: Literal["webcam", "phone", "simulated"] = "webcam"
    character: Literal["standard", "long", "short"] | None = None  # None = not reported, stored as empty


class RepResultIn(BaseModel):
    exercise_id: int
    rep_index: int = Field(ge=0)
    evaluation: Literal["criteria_met", "needs_correction", "unable_to_assess"]
    reasons: list[str] = []
    confidence: float = Field(ge=0, le=1)
    dtw_cost: float | None = None
    peak_value: float | None = None
    duration_ms: int | None = None


class ExerciseSummaryIn(BaseModel):
    exercise_id: int
    target_reps: int = Field(ge=0)
    completed_reps: int = Field(ge=0)
    attempted_reps: int = Field(ge=0)
    correction_count: int = Field(default=0, ge=0)
    unable_count: int = Field(default=0, ge=0)
    status: Literal["completed", "incomplete", "skipped"] = "completed"
    skip_reason: str = Field(default="", max_length=160)


class SessionResultsIn(BaseModel):
    reps: list[RepResultIn] = Field(default=[], max_length=500)
    summaries: list[ExerciseSummaryIn] = Field(default=[], max_length=40)


class SessionFinishIn(BaseModel):
    status: Literal["completed", "stopped"] = "completed"
    duration_seconds: int = Field(ge=0, le=6 * 3600)


class CheckinIn(BaseModel):
    stage: Literal["pre", "during", "post"] = "during"
    comfort_response: Literal["ok", "mild_discomfort", "pain"]
    note: str = Field(default="", max_length=500)
    assistance_requested: bool = False


class PreferencesIn(BaseModel):
    language: Literal["en", "ur"] = "en"
    accessibility_settings: dict[str, Any] = {}


class ConsentIn(BaseModel):
    consent_type: Literal["data_processing", "share_with_therapist"]
    granted: bool
