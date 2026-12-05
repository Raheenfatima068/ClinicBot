import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from database import get_db
from dependencies import get_current_user
from models import ConditionSuggestion, MedicineBrand, Symptom, User
from routers.prescriptions import (
    _get_doctor_session,
    _require_doctor,
    _safety_context,
)
from services.medicine_suggestions import DISCLAIMER, build_suggestions

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/doctor", tags=["Medicine suggestions"])


# --------------------------------------------------
# GET /doctor/sessions/{session_id}/medicine-suggestions
# --------------------------------------------------
@router.get("/sessions/{session_id}/medicine-suggestions")
def medicine_suggestions(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_doctor(current_user)

    try:
        session = _get_doctor_session(db, session_id, current_user)
        allergies, meds = _safety_context(db, session)

        symptoms = [
            s.symptom_name
            for s in db.query(Symptom).filter(
                Symptom.intake_session_id == session.id
            )
        ]
        complaint_text = " ".join([session.chief_complaint or "", *symptoms])

        conditions = [
            {
                "condition_label": c.condition_label,
                "keywords": c.keywords,
                "ingredient": c.ingredient,
                "note": c.note,
                "reviewed_by": c.reviewed_by,
            }
            for c in db.query(ConditionSuggestion).filter(
                ConditionSuggestion.reviewed_by.isnot(None)
            )
        ]
        brands = [
            {
                "brand_name": b.brand_name,
                "ingredient": b.ingredient,
                "form": b.form,
            }
            for b in db.query(MedicineBrand)
        ]

        patient = session.patient
        age = getattr(patient, "age", None) if patient else None

        return {
            "disclaimer": DISCLAIMER,
            "matched": build_suggestions(
                complaint_text, age, conditions, brands, allergies, meds
            ),
        }

    except HTTPException:
        raise
    except SQLAlchemyError as exc:
        logger.exception("Database error loading medicine suggestions.")
        raise HTTPException(
            status_code=500, detail="Unable to load medicine suggestions."
        ) from exc