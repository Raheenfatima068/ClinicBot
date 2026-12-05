
import logging

from fastapi import Query
from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from database import get_db
from models import User, PatientProfile, IntakeSession
from dependencies import get_current_user


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/intake",
    tags=["Intake Sessions"],
)


# ==================================================
# AUTOMATIC DOCTOR ASSIGNMENT
# ==================================================

def find_suitable_doctor(
    chief_complaint: str | None,
    db: Session,
    tenant_id: int,
) -> User | None:

    """
    Select a doctor from the patient's clinic based on
    the reported complaint.

    This is doctor routing, not medical diagnosis.
    """

    complaint = (chief_complaint or "").strip().lower()

    specialty_keywords = {
        "Cardiology": [
            "chest pain",
            "palpitations",
            "heart pain",
            "heart racing",
            "heartbeat",
        ],
        "Neurology": [
            "headache",
            "migraine",
            "dizziness",
            "seizure",
            "numbness",
            "tingling",
        ],
        "Dermatology": [
            "rash",
            "itching",
            "skin",
            "acne",
            "eczema",
        ],
        "Respiratory Medicine": [
            "cough",
            "breathing",
            "shortness of breath",
            "wheezing",
            "asthma",
        ],
        "Gastroenterology": [
            "stomach pain",
            "abdominal pain",
            "nausea",
            "vomiting",
            "diarrhea",
            "constipation",
        ],
        "Orthopedics": [
            "joint pain",
            "back pain",
            "bone pain",
            "knee pain",
            "fracture",
        ],
    }

    # Only select doctors from the patient's clinic.
    doctors = (
        db.query(User)
        .filter(
            User.role == "doctor",
            User.tenant_id == tenant_id,
        )
        .order_by(User.id)
        .all()
    )

    if not doctors:
        return None

    # Match the complaint with a doctor's specialty.
    for specialty, keywords in specialty_keywords.items():

        if any(keyword in complaint for keyword in keywords):

            matching_doctor = next(
                (
                    doctor
                    for doctor in doctors
                    if (doctor.specialty or "").strip().lower()
                    == specialty.lower()
                ),
                None,
            )

            if matching_doctor:
                return matching_doctor

    # Prefer a general medicine doctor if no specialty matches.
    general_specialties = {
        "general medicine",
        "family medicine",
        "internal medicine",
    }

    general_doctor = next(
        (
            doctor
            for doctor in doctors
            if (doctor.specialty or "").strip().lower()
            in general_specialties
        ),
        None,
    )

    if general_doctor:
        return general_doctor

    # Fallback: first doctor in the same clinic.
    return doctors[0]


# ==================================================
# CREATE INTAKE SESSION
# ==================================================

@router.post("/sessions")
def create_intake_session(
    chief_complaint: str | None = Query(None, max_length=500),
    symptom_duration: str | None = Query(None, max_length=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    # Only patients can create intake sessions.
    if current_user.role != "patient":
        raise HTTPException(
            status_code=403,
            detail="Only patients can create intake sessions",
        )

    # Validate clinic membership.
    if current_user.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Your account is not assigned to a clinic",
        )

    # Find the patient's profile.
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
            detail="Patient profile not found",
        )

    # Automatically assign a suitable doctor.
    assigned_doctor = find_suitable_doctor(
        chief_complaint=chief_complaint,
        db=db,
        tenant_id=current_user.tenant_id,
    )

    if assigned_doctor is None:
        raise HTTPException(
            status_code=503,
            detail=(
                "No doctor is available in your clinic. "
                "Please try again later."
            ),
        )

    # Create the intake session.
    # patient_id references patient_profiles.id.
    session = IntakeSession(
        patient_id=profile.id,
        assigned_doctor_id=assigned_doctor.id,
        status="active",
        chief_complaint=chief_complaint,
        symptom_duration=symptom_duration,
    )

    try:
        db.add(session)

        # Send INSERT to the database and obtain the session ID.
        # The transaction is not committed yet.
        db.flush()

        # Count this patient's sessions, including the new session.
        display_number = (
            db.query(IntakeSession)
            .filter(
                IntakeSession.patient_id == profile.id
            )
            .count()
        )

        # Commit only after the insert and count succeed.
        db.commit()

        # Refresh the session with database-generated values.
        db.refresh(session)

    except SQLAlchemyError:
        db.rollback()

        # Print the complete database exception in the terminal.
        logger.exception(
            "Database error while creating intake session. "
            "Patient profile ID: %s, Doctor ID: %s",
            profile.id,
            assigned_doctor.id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to create intake session",
        )

    # Return the newly created session.
    return {
        "id": session.id,
        "display_number": display_number,
        "patient_id": session.patient_id,
        "assigned_doctor_id": session.assigned_doctor_id,
        "assigned_doctor": {
            "id": assigned_doctor.id,
            "name": assigned_doctor.full_name,
            "specialty": assigned_doctor.specialty,
        },
        "status": session.status,
        "chief_complaint": session.chief_complaint,
        "symptom_duration": session.symptom_duration,
        "created_at": session.created_at,
    }


# ==================================================
# GET PATIENT INTAKE HISTORY
# ==================================================

@router.get("/sessions")
def get_intake_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    # Only patients can access their intake history.
    if current_user.role != "patient":
        raise HTTPException(
            status_code=403,
            detail="Only patients can access their intake history",
        )

    # Validate clinic membership.
    if current_user.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Your account is not assigned to a clinic",
        )

    # Find the patient's profile.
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
            detail="Patient profile not found",
        )

    try:
        # Retrieve only this patient's sessions.
        sessions = (
            db.query(IntakeSession)
            .filter(
                IntakeSession.patient_id == profile.id
            )
            .order_by(IntakeSession.id.desc())
            .all()
        )

        total_sessions = len(sessions)

        result = []

        # Newest session receives the highest display number.
        for index, session in enumerate(sessions):

            session_data = jsonable_encoder(session)

            session_data["display_number"] = (
                total_sessions - index
            )

            result.append(session_data)

        return result

    except SQLAlchemyError:
        logger.exception(
            "Database error while retrieving intake history. "
            "Patient profile ID: %s",
            profile.id,
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve intake history",
        )
