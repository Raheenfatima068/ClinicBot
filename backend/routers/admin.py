from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from database import get_db
from models import User, PatientProfile, IntakeSession, ClinicalSummary
from dependencies import get_current_admin_user
from auth import hash_password


router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
)


class DoctorCreateRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=12)
    specialty: str = Field(min_length=1, max_length=100)


@router.get("/dashboard")
def get_admin_dashboard(
    current_admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    if current_admin.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Admin is not assigned to a clinic.",
        )

    clinic_users = db.query(User).filter(
        User.tenant_id == current_admin.tenant_id
    )

    return {
        "message": "Admin dashboard data retrieved successfully",
        "admin": {
            "id": current_admin.id,
            "name": current_admin.full_name,
            "email": current_admin.email,
            "role": current_admin.role,
        },
        "statistics": {
            "total_users": clinic_users.count(),
            "total_patients": clinic_users.filter(
                User.role == "patient"
            ).count(),
            "total_doctors": clinic_users.filter(
                User.role == "doctor"
            ).count(),
            "total_admins": clinic_users.filter(
                User.role == "admin"
            ).count(),
        },
    }


@router.get("/analytics")
def get_admin_analytics(
    current_admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    if current_admin.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Admin is not assigned to a clinic.",
        )

    tenant_id = current_admin.tenant_id

    # Sessions belong to a clinic through:
    # IntakeSession -> PatientProfile -> User.tenant_id
    clinic_sessions = (
        db.query(IntakeSession)
        .join(
            PatientProfile,
            IntakeSession.patient_id == PatientProfile.id,
        )
        .join(
            User,
            PatientProfile.user_id == User.id,
        )
        .filter(User.tenant_id == tenant_id)
    )

    total_sessions = clinic_sessions.count()

    # Count summaries by review status, scoped to this clinic.
    review_rows = (
        db.query(
            ClinicalSummary.review_status,
            func.count(ClinicalSummary.id),
        )
        .join(
            IntakeSession,
            ClinicalSummary.intake_session_id == IntakeSession.id,
        )
        .join(
            PatientProfile,
            IntakeSession.patient_id == PatientProfile.id,
        )
        .join(
            User,
            PatientProfile.user_id == User.id,
        )
        .filter(User.tenant_id == tenant_id)
        .group_by(ClinicalSummary.review_status)
        .all()
    )

    review_status_counts = {
        status: count for status, count in review_rows
    }

    # Daily session totals for the last seven calendar dates,
    # including today. The DB date grouping uses the session timestamp.
    today = date.today()
    start_date = today - timedelta(days=6)

    activity_rows = (
        db.query(
            func.date(IntakeSession.created_at).label("activity_date"),
            func.count(IntakeSession.id).label("session_count"),
        )
        .join(
            PatientProfile,
            IntakeSession.patient_id == PatientProfile.id,
        )
        .join(
            User,
            PatientProfile.user_id == User.id,
        )
        .filter(
            User.tenant_id == tenant_id,
            IntakeSession.created_at >= datetime.combine(
                start_date,
                datetime.min.time(),
                tzinfo=timezone.utc,
            ),
        )
        .group_by(func.date(IntakeSession.created_at))
        .order_by(func.date(IntakeSession.created_at))
        .all()
    )

    activity_by_date = {
        activity_date.isoformat(): count
        for activity_date, count in activity_rows
        if activity_date is not None
    }

    recent_activity = [
        {
            "date": (start_date + timedelta(days=offset)).isoformat(),
            "sessions": activity_by_date.get(
                (start_date + timedelta(days=offset)).isoformat(),
                0,
            ),
        }
        for offset in range(7)
    ]

    return {
        "total_sessions": total_sessions,
        "total_summaries": sum(review_status_counts.values()),
        "review_status_counts": review_status_counts,
        "recent_activity": recent_activity,
    }


@router.post("/doctors")
def create_doctor(
    doctor_data: DoctorCreateRequest,
    current_admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    if current_admin.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Admin is not assigned to a clinic.",
        )

    full_name = doctor_data.full_name.strip()
    email = doctor_data.email.strip().lower()
    password = doctor_data.password
    specialty = doctor_data.specialty.strip()

    if not full_name:
        raise HTTPException(
            status_code=400,
            detail="Doctor name is required.",
        )

    if not email.endswith("@clinicbot.com"):
        raise HTTPException(
            status_code=400,
            detail="Doctor email must end with @clinicbot.com.",
        )

    if len(password.encode("utf-8")) > 72:
        raise HTTPException(
            status_code=400,
            detail="Password must not exceed 72 UTF-8 bytes.",
        )

    if not specialty:
        raise HTTPException(
            status_code=400,
            detail="Doctor specialty is required.",
        )

    existing_user = (
        db.query(User)
        .filter(User.email == email)
        .first()
    )

    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="This email is already registered.",
        )

    doctor = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(password),
        role="doctor",
        specialty=specialty,
        tenant_id=current_admin.tenant_id,
    )

    try:
        db.add(doctor)
        db.commit()
        db.refresh(doctor)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Doctor account could not be created.",
        )

    return {
        "message": "Doctor created successfully",
        "doctor": {
            "id": doctor.id,
            "full_name": doctor.full_name,
            "email": doctor.email,
            "specialty": doctor.specialty,
            "role": doctor.role,
        },
    }


@router.get("/doctors")
def list_doctors(
    current_admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    if current_admin.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Admin is not assigned to a clinic.",
        )

    doctors = (
        db.query(User)
        .filter(
            User.role == "doctor",
            User.tenant_id == current_admin.tenant_id,
        )
        .order_by(User.full_name)
        .all()
    )

    return {
        "doctors": [
            {
                "id": doctor.id,
                "full_name": doctor.full_name,
                "email": doctor.email,
                "specialty": doctor.specialty,
                "role": doctor.role,
            }
            for doctor in doctors
        ]
    }