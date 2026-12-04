from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from database import get_db
from models import (
    User,
    PatientProfile,
    PatientMedicalHistory,
    PatientMedication,
    PatientAllergy,
    PatientConsent,
    IntakeSession,
    Prescription,
    PrescriptionItem,
)
from dependencies import get_current_user


router = APIRouter(
    prefix="/patients",
    tags=["Patient Profile"]
)


# =========================================================
# MEDICAL PROFILE REQUEST SCHEMAS
# =========================================================

ALLOWED_HISTORY_TYPES = {
    "condition",
    "surgery",
    "hospitalization",
}


class MedicalHistoryItem(BaseModel):
    condition_name: str = Field(min_length=1, max_length=200)
    details: str | None = Field(default=None, max_length=500)
    history_type: str = "condition"

    @field_validator("condition_name")
    @classmethod
    def validate_condition_name(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Condition name cannot be empty.")

        return value

    @field_validator("history_type")
    @classmethod
    def validate_history_type(cls, value):
        value = value.strip().lower()

        if value not in ALLOWED_HISTORY_TYPES:
            raise ValueError("Invalid medical history type.")

        return value


class MedicationItem(BaseModel):
    medication_name: str = Field(min_length=1, max_length=200)
    dosage: str | None = Field(default=None, max_length=100)
    frequency: str | None = Field(default=None, max_length=100)

    @field_validator("medication_name")
    @classmethod
    def validate_medication_name(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Medication name cannot be empty.")

        return value


class AllergyItem(BaseModel):
    allergen: str = Field(min_length=1, max_length=200)
    reaction: str | None = Field(default=None, max_length=500)

    @field_validator("allergen")
    @classmethod
    def validate_allergen(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Allergen cannot be empty.")

        return value


class MedicalProfileUpdate(BaseModel):
    medical_histories: list[MedicalHistoryItem] = Field(
        default_factory=list,
        max_length=100
    )

    medications: list[MedicationItem] = Field(
        default_factory=list,
        max_length=100
    )

    allergies: list[AllergyItem] = Field(
        default_factory=list,
        max_length=100
    )


# =========================================================
# HELPER FUNCTIONS
# =========================================================

def get_current_patient_profile(current_user, db):
    if current_user.role != "patient":
        raise HTTPException(
            status_code=403,
            detail="Only patients can access this resource."
        )

    if current_user.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Patient is not assigned to a clinic."
        )

    profile = (
        db.query(PatientProfile)
        .filter(
            PatientProfile.user_id == current_user.id
        )
        .first()
    )

    if not profile:
        raise HTTPException(
            status_code=404,
            detail="Patient profile not found."
        )

    return profile


def require_current_consent(current_user, db):
    consent = (
        db.query(PatientConsent)
        .filter(
            PatientConsent.user_id == current_user.id,
            PatientConsent.consent_version == "1.0"
        )
        .first()
    )

    if not consent:
        raise HTTPException(
            status_code=403,
            detail="Please accept the current consent before accessing your medical profile."
        )


# =========================================================
# CREATE PATIENT PROFILE
# =========================================================

@router.post("/profile")
def create_patient_profile(
    age: int | None = None,
    gender: str | None = None,
    phone: str | None = None,
    preferred_language: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    existing_profile = (
        db.query(PatientProfile)
        .filter(PatientProfile.user_id == current_user.id)
        .first()
    )

    if existing_profile:
        raise HTTPException(
            status_code=400,
            detail="Patient profile already exists"
        )

    profile = PatientProfile(
        user_id=current_user.id,
        age=age,
        gender=gender,
        phone=phone,
        preferred_language=preferred_language
    )

    db.add(profile)
    db.commit()
    db.refresh(profile)

    return profile


# =========================================================
# GET PATIENT PROFILE
# =========================================================

@router.get("/profile")
def get_patient_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = (
        db.query(PatientProfile)
        .filter(PatientProfile.user_id == current_user.id)
        .first()
    )

    if not profile:
        raise HTTPException(
            status_code=404,
            detail="Patient profile not found"
        )

    return profile


# =========================================================
# GET PATIENT MEDICAL PROFILE
# =========================================================

@router.get("/medical-profile")
def get_medical_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = get_current_patient_profile(current_user, db)

    require_current_consent(current_user, db)

    medical_histories = (
        db.query(PatientMedicalHistory)
        .filter(
            PatientMedicalHistory.patient_profile_id == profile.id
        )
        .all()
    )

    medications = (
        db.query(PatientMedication)
        .filter(
            PatientMedication.patient_profile_id == profile.id
        )
        .all()
    )

    allergies = (
        db.query(PatientAllergy)
        .filter(
            PatientAllergy.patient_profile_id == profile.id
        )
        .all()
    )

    return {
        "medical_histories": [
            {
                "id": item.id,
                "condition_name": item.condition_name,
                "details": item.details,
                "history_type": item.history_type,
            }
            for item in medical_histories
        ],

        "medications": [
            {
                "id": item.id,
                "medication_name": item.medication_name,
                "dosage": item.dosage,
                "frequency": item.frequency,
            }
            for item in medications
        ],

        "allergies": [
            {
                "id": item.id,
                "allergen": item.allergen,
                "reaction": item.reaction,
            }
            for item in allergies
        ]
    }


# =========================================================
# SAVE / UPDATE PATIENT MEDICAL PROFILE
# =========================================================

@router.put("/medical-profile")
def update_medical_profile(
    payload: MedicalProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = get_current_patient_profile(current_user, db)

    require_current_consent(current_user, db)

    try:
        # Remove previous patient-level medical history.
        db.query(PatientMedicalHistory).filter(
            PatientMedicalHistory.patient_profile_id == profile.id
        ).delete(synchronize_session=False)

        # Remove previous patient-level medications.
        db.query(PatientMedication).filter(
            PatientMedication.patient_profile_id == profile.id
        ).delete(synchronize_session=False)

        # Remove previous patient-level allergies.
        db.query(PatientAllergy).filter(
            PatientAllergy.patient_profile_id == profile.id
        ).delete(synchronize_session=False)

        # Save medical history.
        for item in payload.medical_histories:
            db.add(
                PatientMedicalHistory(
                    patient_profile_id=profile.id,
                    condition_name=item.condition_name,
                    details=item.details,
                    history_type=item.history_type,
                )
            )

        # Save regular medications.
        for item in payload.medications:
            db.add(
                PatientMedication(
                    patient_profile_id=profile.id,
                    medication_name=item.medication_name,
                    dosage=item.dosage,
                    frequency=item.frequency,
                )
            )

        # Save allergies.
        for item in payload.allergies:
            db.add(
                PatientAllergy(
                    patient_profile_id=profile.id,
                    allergen=item.allergen,
                    reaction=item.reaction,
                )
            )

        db.commit()

        return {
            "message": "Medical profile saved successfully.",
            "medical_histories_saved": len(payload.medical_histories),
            "medications_saved": len(payload.medications),
            "allergies_saved": len(payload.allergies),
        }

    except SQLAlchemyError:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Unable to save medical profile. Please try again."
        )


# =========================================================
# GET THE LOGGED-IN PATIENT'S OWN PRESCRIPTIONS
# GET /patients/prescriptions
# No ID is accepted: the patient comes from the login token.
# =========================================================

@router.get("/prescriptions")
def get_my_prescriptions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = get_current_patient_profile(current_user, db)

    prescriptions = (
        db.query(Prescription)
        .join(IntakeSession, IntakeSession.id == Prescription.intake_session_id)
        .filter(IntakeSession.patient_id == profile.id)
        .order_by(Prescription.issued_at.desc())
        .all()
    )

    if not prescriptions:
        return {"prescriptions": []}

    ids = [p.id for p in prescriptions]
    items = (
        db.query(PrescriptionItem)
        .filter(PrescriptionItem.prescription_id.in_(ids))
        .order_by(PrescriptionItem.id)
        .all()
    )

    items_by_rx: dict[int, list] = {}
    for it in items:
        items_by_rx.setdefault(it.prescription_id, []).append(
            {
                "medication_name": it.medication_name,
                "dosage": it.dosage,
                "frequency": it.frequency,
                "duration": it.duration,
                "instructions": it.instructions,
            }
        )

    doctor_ids = {p.doctor_id for p in prescriptions}
    doctors = db.query(User).filter(User.id.in_(doctor_ids)).all()
    doctor_names = {d.id: d.full_name for d in doctors}

    return {
        "prescriptions": [
            {
                "id": p.id,
                "session_id": p.intake_session_id,
                "doctor_name": doctor_names.get(p.doctor_id),
                "issued_at": p.issued_at,
                "general_advice": p.general_advice,
                "is_dispensed": p.is_dispensed,
                "verification_code": p.verification_code,
                "items": items_by_rx.get(p.id, []),
            }
            for p in prescriptions
        ]
    }