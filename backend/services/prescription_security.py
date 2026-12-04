import hashlib
import hmac
import json
import os
from datetime import datetime, timezone


def compute_verification_code(
    session_id: int,
    doctor_id: int,
    items: list[dict],
    issued_at: datetime,
) -> str:
    secret = os.getenv("PRESCRIPTION_SECRET", "").strip()
    if not secret:
        raise RuntimeError("PRESCRIPTION_SECRET is not configured.")

    payload = json.dumps(
        {
            "session": session_id,
            "doctor": doctor_id,
            "issued_at": issued_at.astimezone(timezone.utc).isoformat(),
            "items": [
                {
                    "name": i.get("medication_name"),
                    "dosage": i.get("dosage"),
                    "frequency": i.get("frequency"),
                    "duration": i.get("duration"),
                    "instructions": i.get("instructions"),
                }
                for i in items
            ],
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    return hmac.new(
        secret.encode(), payload.encode(), hashlib.sha256
    ).hexdigest()