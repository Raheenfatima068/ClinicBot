import logging

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from database import get_db
from dependencies import get_current_user
from services.audit_log import log_event
from models import (
    ClinicalSummary,
    IntakeSession,
    PatientAllergy,
    PatientMedicalHistory,
    PatientMedication,
    Prescription,
    PrescriptionItem,
    User,
)
from routers.prescriptions import _get_doctor_session, _require_doctor

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/doctor", tags=["Doctor Patient History"])

MAX_PAST_VISITS = 20


# --------------------------------------------------
# PATIENT HISTORY FOR THE REVIEW SCREEN
# GET /doctor/sessions/{session_id}/patient-history
# The doctor must be assigned to this session. Everything returned
# belongs to that session's patient only.
# --------------------------------------------------
@router.get("/sessions/{session_id}/patient-history")
def get_patient_history(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    _require_doctor(current_user)
    session = _get_doctor_session(db, session_id, current_user)
    patient_id = session.patient_id

    # ---- Baseline profile (patient-level, reused across visits) ----
    histories = (
        db.query(PatientMedicalHistory)
        .filter(PatientMedicalHistory.patient_profile_id == patient_id)
        .order_by(PatientMedicalHistory.id)
        .all()
    )
    medications = (
        db.query(PatientMedication)
        .filter(PatientMedication.patient_profile_id == patient_id)
        .order_by(PatientMedication.id)
        .all()
    )
    allergies = (
        db.query(PatientAllergy)
        .filter(PatientAllergy.patient_profile_id == patient_id)
        .order_by(PatientAllergy.id)
        .all()
    )

    # ---- Earlier visits of the same patient ----
    past_sessions = (
        db.query(IntakeSession)
        .filter(
            IntakeSession.patient_id == patient_id,
            IntakeSession.id != session_id,
        )
        .order_by(IntakeSession.created_at.desc())
        .limit(MAX_PAST_VISITS)
        .all()
    )
    past_ids = [s.id for s in past_sessions]

    summaries_by_session: dict[int, ClinicalSummary] = {}
    prescriptions_by_session: dict[int, Prescription] = {}
    items_by_prescription: dict[int, list[dict]] = {}

    if past_ids:
        for summary in (
            db.query(ClinicalSummary)
            .filter(ClinicalSummary.intake_session_id.in_(past_ids))
            .all()
        ):
            summaries_by_session[summary.intake_session_id] = summary

        prescriptions = (
            db.query(Prescription)
            .filter(Prescription.intake_session_id.in_(past_ids))
            .all()
        )
        for rx in prescriptions:
            prescriptions_by_session[rx.intake_session_id] = rx

        rx_ids = [rx.id for rx in prescriptions]
        if rx_ids:
            for item in (
                db.query(PrescriptionItem)
                .filter(PrescriptionItem.prescription_id.in_(rx_ids))
                .order_by(PrescriptionItem.id)
                .all()
            ):
                items_by_prescription.setdefault(item.prescription_id, []).append(
                    {
                        "medication_name": item.medication_name,
                        "dosage": item.dosage,
                        "frequency": item.frequency,
                        "duration": item.duration,
                    }
                )

    visits = []
    for s in past_sessions:
        summary = summaries_by_session.get(s.id)
        rx = prescriptions_by_session.get(s.id)

        severity = None
        if summary is not None and isinstance(summary.structured_data, dict):
            severity = summary.structured_data.get("overall_severity")

        visits.append(
            {
                "session_id": s.id,
                "date": s.created_at,
                "chief_complaint": s.chief_complaint,
                "symptom_duration": s.symptom_duration,
                "review_status": summary.review_status if summary else None,
                "severity": severity,
                "prescription": (
                    {
                        "issued_at": rx.issued_at,
                        "is_dispensed": rx.is_dispensed,
                        "items": items_by_prescription.get(rx.id, []),
                    }
                    if rx
                    else None
                ),
            }
        )

    log_event("patient_history.view", user=current_user, request=request, target_type="session", target_id=session_id)
    return {
        "baseline": {
            "allergies": [
                {"allergen": a.allergen, "reaction": a.reaction} for a in allergies
            ],
            "medical_history": [
                {
                    "condition_name": h.condition_name,
                    "details": h.details,
                    "history_type": h.history_type,
                }
                for h in histories
            ],
            "medications": [
                {
                    "medication_name": m.medication_name,
                    "dosage": m.dosage,
                    "frequency": m.frequency,
                }
                for m in medications
            ],
        },
        "past_visits": visits,
    }