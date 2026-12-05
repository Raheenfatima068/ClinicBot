
from fastapi import Query
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from database import get_db
from models import (
    User,
    IntakeSession,
    Symptom,
    MedicalHistory,
    Medication,
    Allergy,
    ClinicalSummary,
)
from dependencies import get_current_user


router = APIRouter(
    prefix="/conversation",
    tags=["Conversational Intake"],
)


# --------------------------------------------------
# SESSION AUTHORIZATION
# --------------------------------------------------

def get_session(
    session_id: int,
    current_user: User,
    db: Session,
) -> IntakeSession:

    if current_user.role != "patient":
        raise HTTPException(
            status_code=403,
            detail="Only patients can access conversational intake.",
        )

    if current_user.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Your account is not assigned to a clinic.",
        )

    session = (
        db.query(IntakeSession)
        .filter(
            IntakeSession.id == session_id,
            IntakeSession.patient.has(user_id=current_user.id),
        )
        .first()
    )

    if session is None:
        raise HTTPException(
            status_code=404,
            detail="Intake session not found.",
        )

    patient = session.patient

    if (
        patient is None
        or patient.user is None
        or patient.user.tenant_id != current_user.tenant_id
    ):
        raise HTTPException(
            status_code=404,
            detail="Intake session not found.",
        )

    doctor = (
        db.query(User)
        .filter(
            User.id == session.assigned_doctor_id,
            User.role == "doctor",
            User.tenant_id == current_user.tenant_id,
        )
        .first()
    )

    if doctor is None:
        raise HTTPException(
            status_code=403,
            detail="The session is not assigned to a doctor in your clinic.",
        )

    return session


# --------------------------------------------------
# QUESTION DEFINITIONS
# --------------------------------------------------

QUESTIONS = {
    "chief_complaint": "What is your main health concern today?",
    "symptom_duration": "How long have you been experiencing this problem?",
    "symptoms": "What symptoms are you experiencing?",
    "medical_history": (
        "Do you have any previous medical conditions or health history?"
    ),
    "medications": "Are you currently taking any medications?",
    "allergies": (
        "Do you have any known allergies to medicines, foods, or other substances?"
    ),
    "previous_experience": (
        "Have you experienced this same problem before?"
    ),
    "complete": "Thank you. We have collected the basic information.",
}

FIELD_ORDER = [
    "chief_complaint",
    "symptom_duration",
    "symptoms",
    "medical_history",
    "medications",
    "allergies",
    "previous_experience",
]


# --------------------------------------------------
# GET SAVED ANSWERS
# GET /conversation/sessions/{session_id}/answers
# --------------------------------------------------

@router.get("/sessions/{session_id}/answers")
def get_saved_answers(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = get_session(session_id, current_user, db)

    answers = []

    if session.chief_complaint:
        answers.append({
            "field": "chief_complaint",
            "question": QUESTIONS["chief_complaint"],
            "answer": session.chief_complaint,
        })

    if session.symptom_duration:
        answers.append({
            "field": "symptom_duration",
            "question": QUESTIONS["symptom_duration"],
            "answer": session.symptom_duration,
        })

    symptom = (
        db.query(Symptom)
        .filter(Symptom.intake_session_id == session.id)
        .first()
    )

    if symptom:
        answers.append({
            "field": "symptoms",
            "question": QUESTIONS["symptoms"],
            "answer": symptom.symptom_name,
        })

    history = (
        db.query(MedicalHistory)
        .filter(MedicalHistory.intake_session_id == session.id)
        .first()
    )

    if history:
        answers.append({
            "field": "medical_history",
            "question": QUESTIONS["medical_history"],
            "answer": history.condition_name,
        })

    medication = (
        db.query(Medication)
        .filter(Medication.intake_session_id == session.id)
        .first()
    )

    if medication:
        answers.append({
            "field": "medications",
            "question": QUESTIONS["medications"],
            "answer": medication.medication_name,
        })

    allergy = (
        db.query(Allergy)
        .filter(Allergy.intake_session_id == session.id)
        .first()
    )

    if allergy:
        answers.append({
            "field": "allergies",
            "question": QUESTIONS["allergies"],
            "answer": allergy.allergen,
        })

    if session.previous_experience:
        answers.append({
            "field": "previous_experience",
            "question": QUESTIONS["previous_experience"],
            "answer": session.previous_experience,
        })

    return {"answers": answers}


# --------------------------------------------------
# GET NEXT INTAKE QUESTION
# GET /conversation/sessions/{session_id}/next-question
# --------------------------------------------------

@router.get("/sessions/{session_id}/next-question")
def get_next_question(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = get_session(session_id, current_user, db)

    if not session.chief_complaint:
        field = "chief_complaint"

    elif not session.symptom_duration:
        field = "symptom_duration"

    elif not db.query(Symptom).filter(
        Symptom.intake_session_id == session.id
    ).first():
        field = "symptoms"

    elif not db.query(MedicalHistory).filter(
        MedicalHistory.intake_session_id == session.id
    ).first():
        field = "medical_history"

    elif not db.query(Medication).filter(
        Medication.intake_session_id == session.id
    ).first():
        field = "medications"

    elif not db.query(Allergy).filter(
        Allergy.intake_session_id == session.id
    ).first():
        field = "allergies"

    elif not session.previous_experience:
        field = "previous_experience"

    else:
        field = "complete"

    return {
        "question": QUESTIONS[field],
        "field": field,
    }


# --------------------------------------------------
# SUBMIT OR UPDATE INTAKE ANSWER
# POST /conversation/sessions/{session_id}/answer
# --------------------------------------------------

@router.post("/sessions/{session_id}/answer")
def submit_answer(
    session_id: int,
    answer: str = Query(..., min_length=1, max_length=2000),
    field: str | None = Query(None, max_length=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session = get_session(session_id, current_user, db)

    answer = answer.strip()

    if not answer:
        raise HTTPException(
            status_code=422,
            detail="Answer cannot be empty.",
        )

    if len(answer) > 2000:
        raise HTTPException(
            status_code=422,
            detail="Answer must not exceed 2000 characters.",
        )

    if field is not None and field not in FIELD_ORDER:
        raise HTTPException(
            status_code=422,
            detail="Invalid intake question field.",
        )

    try:
        saved_field = None
        editing_existing_answer = False

        # UPDATE AN EXISTING ANSWER

        if field == "chief_complaint" and session.chief_complaint:
            session.chief_complaint = answer
            saved_field = field
            editing_existing_answer = True

        elif field == "symptom_duration" and session.symptom_duration:
            session.symptom_duration = answer
            saved_field = field
            editing_existing_answer = True

        elif field == "symptoms":
            symptom = (
                db.query(Symptom)
                .filter(Symptom.intake_session_id == session.id)
                .first()
            )

            if symptom:
                symptom.symptom_name = answer
                saved_field = field
                editing_existing_answer = True

        elif field == "medical_history":
            history = (
                db.query(MedicalHistory)
                .filter(MedicalHistory.intake_session_id == session.id)
                .first()
            )

            if history:
                history.condition_name = answer
                saved_field = field
                editing_existing_answer = True

        elif field == "medications":
            medication = (
                db.query(Medication)
                .filter(Medication.intake_session_id == session.id)
                .first()
            )

            if medication:
                medication.medication_name = answer
                saved_field = field
                editing_existing_answer = True

        elif field == "allergies":
            allergy = (
                db.query(Allergy)
                .filter(Allergy.intake_session_id == session.id)
                .first()
            )

            if allergy:
                allergy.allergen = answer
                saved_field = field
                editing_existing_answer = True

        elif field == "previous_experience" and session.previous_experience:
            session.previous_experience = answer
            saved_field = field
            editing_existing_answer = True

        # SAVE A NEW ANSWER IN THE NEXT EMPTY FIELD

        if not editing_existing_answer:

            if not session.chief_complaint:
                session.chief_complaint = answer
                saved_field = "chief_complaint"

            elif not session.symptom_duration:
                session.symptom_duration = answer
                saved_field = "symptom_duration"

            elif not db.query(Symptom).filter(
                Symptom.intake_session_id == session.id
            ).first():
                db.add(
                    Symptom(
                        intake_session_id=session.id,
                        symptom_name=answer,
                    )
                )
                saved_field = "symptoms"

            elif not db.query(MedicalHistory).filter(
                MedicalHistory.intake_session_id == session.id
            ).first():
                db.add(
                    MedicalHistory(
                        intake_session_id=session.id,
                        condition_name=answer,
                    )
                )
                saved_field = "medical_history"

            elif not db.query(Medication).filter(
                Medication.intake_session_id == session.id
            ).first():
                db.add(
                    Medication(
                        intake_session_id=session.id,
                        medication_name=answer,
                    )
                )
                saved_field = "medications"

            elif not db.query(Allergy).filter(
                Allergy.intake_session_id == session.id
            ).first():
                db.add(
                    Allergy(
                        intake_session_id=session.id,
                        allergen=answer,
                    )
                )
                saved_field = "allergies"

            elif not session.previous_experience:
                session.previous_experience = answer
                saved_field = "previous_experience"

            else:
                return {
                    "message": "Basic intake information is already complete.",
                    "field": "complete",
                }

            # PREVENT SAVING INTO A DIFFERENT QUESTION

            if field is not None and saved_field != field:
                db.rollback()

                raise HTTPException(
                    status_code=409,
                    detail=(
                        "The intake question has changed. "
                        "Please reload the current question."
                    ),
                )

        # INVALIDATE AN OLD SUMMARY AFTER AN EDIT

        if editing_existing_answer:
            clinical_summary = (
                db.query(ClinicalSummary)
                .filter(
                    ClinicalSummary.intake_session_id == session.id
                )
                .first()
            )

            if clinical_summary:
                clinical_summary.summary = (
                    "The patient's intake answers have changed. "
                    "A new clinical summary must be generated."
                )

                # Clear previously generated structured JSON
                clinical_summary.structured_data = None

                clinical_summary.generation_status = "failed"
                clinical_summary.review_status = "pending"
                clinical_summary.doctor_notes = None

        # SAVE CHANGES

        db.commit()

    except HTTPException:
        raise

    except SQLAlchemyError:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Unable to save the answer.",
        )

    return {
        "message": (
            "Answer updated successfully."
            if editing_existing_answer
            else "Answer saved successfully."
        ),
        "field": saved_field,
        "answer": answer,
        "updated": editing_existing_answer,
    }
