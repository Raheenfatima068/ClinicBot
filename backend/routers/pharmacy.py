import hmac
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from database import get_db
from dependencies import get_current_user
from models import Prescription, PrescriptionItem, User
from services.prescription_security import compute_verification_code
from services.audit_log import log_event

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/pharmacy", tags=["Pharmacy"])


def _looks_like_code(code: str) -> bool:
    return len(code) == 64 and all(c in "0123456789abcdef" for c in code.lower())


@router.post("/dispense/{code}")
def dispense_prescription(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    if current_user.role != "pharmacist":
        raise HTTPException(status_code=403, detail="Only pharmacists can dispense.")

    if not _looks_like_code(code):
        raise HTTPException(status_code=404, detail="Prescription not found.")

    prescription = (
        db.query(Prescription)
        .filter(Prescription.verification_code == code.lower())
        .with_for_update()
        .first()
    )
    if prescription is None:
        raise HTTPException(status_code=404, detail="Prescription not found.")

    items = (
        db.query(PrescriptionItem)
        .filter(PrescriptionItem.prescription_id == prescription.id)
        .order_by(PrescriptionItem.id)
        .all()
    )
    item_dicts = [
        {
            "medication_name": i.medication_name,
            "dosage": i.dosage,
            "frequency": i.frequency,
            "duration": i.duration,
            "instructions": i.instructions,
        }
        for i in items
    ]

    try:
        expected = compute_verification_code(
            prescription.intake_session_id,
            prescription.doctor_id,
            item_dicts,
            prescription.issued_at,
        )
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500, detail="Verification is not configured."
        ) from exc

    if not hmac.compare_digest(expected, prescription.verification_code):
        logger.warning("Dispense refused: prescription %s is tampered.", prescription.id)
        raise HTTPException(
            status_code=409, detail="Prescription failed its integrity check."
        )

    if prescription.is_dispensed:
        raise HTTPException(status_code=409, detail="Already dispensed.")

    prescription.is_dispensed = True
    prescription.dispensed_at = datetime.now(timezone.utc)
    db.commit()

    log_event("prescription.dispense", user=current_user, request=request, target_type="prescription", target_id=prescription.id)
    logger.info(
        "Prescription %s dispensed by user %s.", prescription.id, current_user.id
    )
    return {
        "status": "dispensed",
        "dispensed_at": prescription.dispensed_at,
    }