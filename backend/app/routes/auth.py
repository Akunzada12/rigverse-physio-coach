from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session as DbSession

from .. import models, schemas
from ..config import get_settings
from ..database import get_db
from ..deps import COOKIE_NAME, get_current_user, require_patient
from ..security import create_access_token, hash_password, login_limiter, register_limiter, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no look-alikes (0/O, 1/I)


def new_therapist_code(db: DbSession) -> str:
    while True:
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        if not db.scalar(select(models.Therapist).where(models.Therapist.therapist_code == code)):
            return code


def _secure_cookie(request: Request) -> bool:
    mode = settings.cookie_secure.lower()
    if mode in ("true", "1", "yes"):
        return True
    if mode in ("false", "0", "no"):
        return False
    return request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"


def _set_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(COOKIE_NAME, token, max_age=settings.access_token_minutes * 60, httponly=True,
                        samesite="strict", secure=_secure_cookie(request), path="/")


def me_out(user: models.User) -> schemas.MeOut:
    out = schemas.MeOut(id=user.id, name=user.name, email=user.email, role=user.role)
    if user.patient:
        out.patient_id = user.patient.id
        if user.patient.therapist:
            out.linked_therapist = user.patient.therapist.user.name
    if user.therapist:
        out.therapist_id = user.therapist.id
        out.therapist_code = user.therapist.therapist_code
    return out


@router.post("/register", response_model=schemas.MeOut, status_code=201)
def register(body: schemas.RegisterIn, request: Request, response: Response, db: DbSession = Depends(get_db)):
    email = body.email.lower()
    if not register_limiter.allow(request.client.host if request.client else "?"):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many sign-ups from this address. Please try later.")
    if db.scalar(select(models.User).where(models.User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    if body.role == "therapist":
        if not settings.therapist_invite_code:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Physiotherapist registration is disabled on this server")
        if not secrets.compare_digest(body.invite_code or "", settings.therapist_invite_code):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid invite code")
    therapist_for_patient = None
    if body.role == "patient" and body.therapist_code:
        therapist_for_patient = db.scalar(
            select(models.Therapist).where(models.Therapist.therapist_code == body.therapist_code.upper().strip()))
        if not therapist_for_patient:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown physiotherapist code")
    user = models.User(name=body.name.strip(), email=email, password_hash=hash_password(body.password), role=body.role)
    db.add(user)
    db.flush()
    if body.role == "therapist":
        user.therapist = models.Therapist(user_id=user.id, qualifications=body.qualifications,
                                          therapist_code=new_therapist_code(db))
    else:
        user.patient = models.Patient(user_id=user.id, therapist_id=therapist_for_patient.id if therapist_for_patient else None,
                                      profile_details={})
        if therapist_for_patient:  # entering the code is the patient's consent to share results
            db.add(models.Consent(user_id=user.id, consent_type="share_with_therapist", granted=True))
    db.add(models.UserPreference(user_id=user.id, language="en", accessibility_settings={}))
    db.commit()
    _set_cookie(response, request, create_access_token(user.id, user.role))
    return me_out(user)


@router.post("/login", response_model=schemas.MeOut)
def login(body: schemas.LoginIn, request: Request, response: Response, db: DbSession = Depends(get_db)):
    email = body.email.lower()
    ip = request.client.host if request.client else "?"
    if not login_limiter.allow(f"{ip}:{email}"):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Please wait a minute.")
    user = db.scalar(select(models.User).where(models.User.email == email))
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    _set_cookie(response, request, create_access_token(user.id, user.role))
    return me_out(user)


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")


@router.get("/me", response_model=schemas.MeOut)
def me(user: models.User = Depends(get_current_user)):
    return me_out(user)


@router.post("/link-therapist", response_model=schemas.MeOut)
def link_therapist(body: schemas.LinkTherapistIn, user: models.User = Depends(get_current_user),
                   patient: models.Patient = Depends(require_patient), db: DbSession = Depends(get_db)):
    t = db.scalar(select(models.Therapist).where(models.Therapist.therapist_code == body.therapist_code.upper().strip()))
    if not t:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown physiotherapist code")
    patient.therapist_id = t.id
    db.add(models.Consent(user_id=user.id, consent_type="share_with_therapist", granted=True))
    db.commit()
    db.refresh(user)
    return me_out(user)


@router.post("/unlink-therapist", response_model=schemas.MeOut)
def unlink_therapist(user: models.User = Depends(get_current_user), patient: models.Patient = Depends(require_patient),
                     db: DbSession = Depends(get_db)):
    patient.therapist_id = None
    db.add(models.Consent(user_id=user.id, consent_type="share_with_therapist", granted=False))
    db.commit()
    db.refresh(user)
    return me_out(user)
