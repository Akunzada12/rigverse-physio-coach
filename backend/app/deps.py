from __future__ import annotations

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session as DbSession

from . import models
from .database import get_db
from .security import decode_token

COOKIE_NAME = "animated_token"


def _extract_token(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return request.cookies.get(COOKIE_NAME)


def get_current_user(request: Request, db: DbSession = Depends(get_db)) -> models.User:
    token = _extract_token(request)
    payload = decode_token(token) if token else None
    if not payload:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    user = db.get(models.User, int(payload["sub"]))
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    return user


def require_patient(user: models.User = Depends(get_current_user)) -> models.Patient:
    if user.role != "patient" or not user.patient:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Patients only")
    return user.patient


def require_therapist(user: models.User = Depends(get_current_user)) -> models.Therapist:
    if user.role != "therapist" or not user.therapist:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Physiotherapists only")
    return user.therapist


def get_accessible_patient(patient_id: int, user: models.User, db: DbSession) -> models.Patient:
    """A patient may access themselves; a physiotherapist only their own linked patients."""
    patient = db.get(models.Patient, patient_id)
    if not patient:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Patient not found")
    if user.role == "patient":
        if not user.patient or user.patient.id != patient.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
    elif user.role == "therapist":
        if not user.therapist or patient.therapist_id != user.therapist.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
    else:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed")
    return patient
