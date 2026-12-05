"""Seed an empty ClinicBot database: one clinic, three demo accounts and
the medicine reference data. Safe to run twice (existing rows are skipped).

Passwords come from environment variables, never from the repo:
  SEED_ADMIN_PASSWORD, SEED_DOCTOR_PASSWORD, SEED_PHARMACIST_PASSWORD
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from auth import hash_password
from database import Base, SessionLocal, engine
from models import Clinic, ConditionSuggestion, MedicineBrand, User

CLINIC_NAME = "ClinicBot Demo Clinic"
CLINIC_SLUG = "clinicbot-main"
REVIEW_LABEL = "Reference data prepared by the student, pending clinical validation"

ACCOUNTS = [
    {"role": "admin", "env": "SEED_ADMIN_PASSWORD", "email": "raheen@gmail.com",
     "full_name": "Raheen Fatima", "specialty": None},
    {"role": "doctor", "env": "SEED_DOCTOR_PASSWORD", "email": "doctor.demo@clinicbot.com",
     "full_name": "Dr. Ahmed Khan", "specialty": "General Physician"},
    {"role": "pharmacist", "env": "SEED_PHARMACIST_PASSWORD", "email": "pharmacist.demo@clinicbot.com",
     "full_name": "Demo Pharmacist", "specialty": None},
]


def check_passwords(db):
    problems = []
    for a in ACCOUNTS:
        exists = db.query(User).filter(User.email == a["email"]).first()
        if exists:
            continue
        pw = os.getenv(a["env"], "")
        if len(pw) < 12 or len(pw.encode("utf-8")) > 72:
            problems.append(f"{a['env']} must be 12 to 72 characters")
    return problems


def main():
    host = engine.url.host or "unknown"
    print(f"Target database host: {host}")
    if input("Type yes to seed this database: ").strip().lower() != "yes":
        print("Cancelled. Nothing changed.")
        return

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        problems = check_passwords(db)
        if problems:
            print("Not seeded. Fix these first:")
            for p in problems:
                print("  -", p)
            sys.exit(1)

        clinic = db.query(Clinic).filter(Clinic.slug == CLINIC_SLUG).first()
        if clinic is None:
            clinic = Clinic(name=CLINIC_NAME, slug=CLINIC_SLUG)
            db.add(clinic)
            db.flush()
            print("created clinic", CLINIC_SLUG)

        for a in ACCOUNTS:
            if db.query(User).filter(User.email == a["email"]).first():
                print("skipped (exists):", a["email"])
                continue
            db.add(User(
                full_name=a["full_name"], email=a["email"],
                password_hash=hash_password(os.environ[a["env"]]),
                role=a["role"], specialty=a["specialty"], tenant_id=clinic.id,
            ))
            print("created", a["role"], a["email"])

        data = json.loads(
            (Path(__file__).parent / "seed_data" / "reference_data.json")
            .read_text(encoding="utf-8")
        )
        added_b = 0
        for b in data["brands"]:
            if not db.query(MedicineBrand).filter(
                MedicineBrand.brand_name == b["brand_name"]
            ).first():
                db.add(MedicineBrand(**b))
                added_b += 1
        added_c = 0
        now = datetime.now(timezone.utc)
        for c in data["conditions"]:
            if not db.query(ConditionSuggestion).filter(
                ConditionSuggestion.condition_label == c["condition_label"],
                ConditionSuggestion.ingredient == c["ingredient"],
            ).first():
                db.add(ConditionSuggestion(
                    condition_label=c["condition_label"], keywords=c["keywords"],
                    ingredient=c["ingredient"], note=c["note"],
                    reviewed_by=REVIEW_LABEL, reviewed_at=now,
                ))
                added_c += 1
        db.commit()
        print(f"reference data: {added_b} brands and {added_c} conditions added")
        print("Seed complete.")
    except Exception:
        db.rollback()
        print("Seeding failed. No changes were saved.")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
