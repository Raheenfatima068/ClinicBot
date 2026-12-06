import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

# IMPORTANT: copy these three import lines from the top of routers/doctor.py
# so they match your project:
from database import get_db
from dependencies import get_current_user
from models import (
    Allergy, ClinicalSummary, IntakeSession, Medication, PatientAllergy,
    PatientMedication, PatientProfile, Prescription, PrescriptionItem,
    MedicineBrand, PrescriptionSafetyOverride, User,
)
from schemas import PrescriptionCheckRequest, PrescriptionCreate
from services.prescription_security import compute_verification_code
from services.safety_check import check_prescription
from services.audit_log import log_event

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/doctor", tags=["Prescriptions"])


def _require_doctor(user: User) -> None:
    if user.role != "doctor":
        raise HTTPException(status_code=403, detail="Doctor access required.")


def _get_doctor_session(db: Session, session_id: int, doctor: User) -> IntakeSession:
    session = (
        db.query(IntakeSession)
        .join(PatientProfile, IntakeSession.patient_id == PatientProfile.id)
        .join(User, PatientProfile.user_id == User.id)
        .filter(
            IntakeSession.id == session_id,
            IntakeSession.assigned_doctor_id == doctor.id,
            User.tenant_id == doctor.tenant_id,
        )
        .first()
    )
    if session is None:
        raise HTTPException(status_code=404, detail="Intake session not found.")
    return session


def _brands(db: Session) -> list[dict]:
    # Brand -> ingredient map, so the safety check can tell that
    # Panadol and Calpol are both paracetamol.
    return [
        {"brand_name": b.brand_name, "ingredient": b.ingredient}
        for b in db.query(MedicineBrand)
    ]


def _safety_context(db: Session, session: IntakeSession):
    allergies = [
        a.allergen
        for a in db.query(PatientAllergy).filter(
            PatientAllergy.patient_profile_id == session.patient_id
        )
    ] + [
        a.allergen
        for a in db.query(Allergy).filter(
            Allergy.intake_session_id == session.id
        )
    ]
    meds = [
        m.medication_name
        for m in db.query(PatientMedication).filter(
            PatientMedication.patient_profile_id == session.patient_id
        )
    ] + [
        m.medication_name
        for m in db.query(Medication).filter(
            Medication.intake_session_id == session.id
        )
    ]
    return list(dict.fromkeys(allergies)), list(dict.fromkeys(meds))


def _serialize(prescription: Prescription) -> dict:
    return {
        "id": prescription.id,
        "session_id": prescription.intake_session_id,
        "verification_code": prescription.verification_code,
        "general_advice": prescription.general_advice,
        "issued_at": prescription.issued_at,
        "is_dispensed": prescription.is_dispensed,
        "items": [
            {
                "medication_name": i.medication_name,
                "dosage": i.dosage,
                "frequency": i.frequency,
                "duration": i.duration,
                "instructions": i.instructions,
            }
            for i in prescription.items
        ],
    }


# --------------------------------------------------
# SAFETY CHECK (live, before the doctor submits)
# POST /doctor/sessions/{session_id}/prescription/check
# --------------------------------------------------
@router.post("/sessions/{session_id}/prescription/check")
def check_prescription_safety(
    session_id: int,
    data: PrescriptionCheckRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_doctor(current_user)
    session = _get_doctor_session(db, session_id, current_user)
    allergies, meds = _safety_context(db, session)

    warnings = check_prescription(
        [i.medication_name for i in data.items], allergies, meds,
        brands=_brands(db),
    )
    return {"has_warnings": bool(warnings), "warnings": warnings}


# --------------------------------------------------
# ISSUE PRESCRIPTION
# POST /doctor/sessions/{session_id}/prescription
# --------------------------------------------------
@router.post("/sessions/{session_id}/prescription", status_code=201)
def issue_prescription(
    session_id: int,
    data: PrescriptionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    _require_doctor(current_user)

    try:
        session = _get_doctor_session(db, session_id, current_user)

        summary = (
            db.query(ClinicalSummary)
            .filter(ClinicalSummary.intake_session_id == session_id)
            .first()
        )
        if summary is None:
            raise HTTPException(status_code=404, detail="Clinical summary not found.")

        if summary.review_status not in {"reviewed", "approved"}:
            raise HTTPException(
                status_code=409,
                detail="Review the clinical summary before issuing a prescription.",
            )

        if (
            db.query(Prescription)
            .filter(Prescription.intake_session_id == session_id)
            .first()
        ):
            raise HTTPException(
                status_code=409,
                detail="A prescription was already issued for this session.",
            )

        allergies, meds = _safety_context(db, session)
        warnings = check_prescription(
            [i.medication_name for i in data.items], allergies, meds,
        brands=_brands(db),
        )

        if warnings and not data.acknowledge_warnings:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Safety warnings must be acknowledged.",
                    "warnings": warnings,
                },
            )

        items = [i.model_dump() for i in data.items]
        issued_at = datetime.now(timezone.utc)

        try:
            code = compute_verification_code(
                session_id, current_user.id, items, issued_at
            )
        except RuntimeError as exc:
            logger.error("Prescription secret missing.")
            raise HTTPException(
                status_code=500, detail="Prescription signing is not configured."
            ) from exc

        prescription = Prescription(
            intake_session_id=session_id,
            doctor_id=current_user.id,
            verification_code=code,
            general_advice=data.general_advice,
            issued_at=issued_at,
            items=[PrescriptionItem(**item) for item in items],
        )
        db.add(prescription)
        db.flush()

        if warnings:
            db.add(
                PrescriptionSafetyOverride(
                    prescription_id=prescription.id,
                    doctor_id=current_user.id,
                    warnings=warnings,
                )
            )

        db.commit()
        db.refresh(prescription)

        result = _serialize(prescription)
        result["warnings_overridden"] = warnings
        log_event("prescription.issue", user=current_user, request=request, target_type="session", target_id=session_id)
        return result

    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="A prescription was already issued for this session.",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Database error issuing prescription.")
        raise HTTPException(
            status_code=500, detail="Unable to save the prescription."
        ) from exc


# --------------------------------------------------
# GET PRESCRIPTION
# GET /doctor/sessions/{session_id}/prescription
# --------------------------------------------------
@router.get("/sessions/{session_id}/prescription")
def get_prescription(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_doctor(current_user)
    _get_doctor_session(db, session_id, current_user)

    prescription = (
        db.query(Prescription)
        .filter(Prescription.intake_session_id == session_id)
        .first()
    )
    if prescription is None:
        raise HTTPException(status_code=404, detail="No prescription issued yet.")
    return _serialize(prescription)