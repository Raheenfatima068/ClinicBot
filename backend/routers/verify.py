import hmac
import io
import logging
import os

import qrcode
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from database import get_db
from models import Prescription, PrescriptionItem, User
from services.prescription_security import compute_verification_code

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/verify", tags=["Prescription Verification"])


def _looks_like_code(code: str) -> bool:
    return len(code) == 64 and all(c in "0123456789abcdef" for c in code.lower())


# --------------------------------------------------
# PUBLIC VERIFICATION (no login: pharmacies scan the QR)
# GET /verify/{code}
# Returns only what a pharmacy needs. No patient name.
# --------------------------------------------------
@router.get("/{code}")
def verify_prescription(code: str, db: Session = Depends(get_db)):
    if not _looks_like_code(code):
        raise HTTPException(status_code=404, detail="Prescription not found.")

    prescription = (
        db.query(Prescription)
        .filter(Prescription.verification_code == code.lower())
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
        logger.error("Prescription secret missing during verification.")
        raise HTTPException(
            status_code=500, detail="Verification is not configured."
        ) from exc

    integrity_ok = hmac.compare_digest(expected, prescription.verification_code)

    if not integrity_ok:
        logger.warning("Prescription %s failed integrity check.", prescription.id)
        return {
            "valid": False,
            "status": "tampered",
            "message": "This prescription does not match its signature.",
        }

    doctor = db.get(User, prescription.doctor_id)

    return {
        "valid": True,
        "status": "dispensed" if prescription.is_dispensed else "active",
        "doctor_name": doctor.full_name if doctor else None,
        "issued_at": prescription.issued_at,
        "general_advice": prescription.general_advice,
        "items": item_dicts,
        "is_dispensed": prescription.is_dispensed,
        "dispensed_at": prescription.dispensed_at,
    }


# --------------------------------------------------
# QR IMAGE for a prescription's public verification page
# GET /verify/{code}/qr
# --------------------------------------------------
@router.get("/{code}/qr")
def verification_qr(code: str, db: Session = Depends(get_db)):
    if not _looks_like_code(code):
        raise HTTPException(status_code=404, detail="Prescription not found.")

    exists = (
        db.query(Prescription.id)
        .filter(Prescription.verification_code == code.lower())
        .first()
    )
    if exists is None:
        raise HTTPException(status_code=404, detail="Prescription not found.")

    app_url = os.getenv("APP_URL", "http://localhost:3000").rstrip("/")
    img = qrcode.make(f"{app_url}/verify/{code.lower()}")

    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    return Response(content=buffer.getvalue(), media_type="image/png")