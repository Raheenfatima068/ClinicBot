
from getpass import getpass

from auth import hash_password
from database import SessionLocal
from models import User


DOCTOR_ID = 2

print("\n=== ClinicBot Doctor Password Reset ===")

password = getpass("Enter your new doctor password: ")
confirm_password = getpass("Confirm your new password: ")

if password != confirm_password:
    print("Error: Passwords do not match.")
    raise SystemExit(1)

if len(password.encode("utf-8")) > 72:
    print("Error: Password must not exceed 72 UTF-8 bytes.")
    raise SystemExit(1)

if len(password) < 8:
    print("Error: Password must contain at least 8 characters.")
    raise SystemExit(1)

db = SessionLocal()

try:
    doctor = db.query(User).filter(User.id == DOCTOR_ID).first()

    if doctor is None:
        print(f"Error: User ID {DOCTOR_ID} was not found.")
        raise SystemExit(1)

    if doctor.role != "doctor":
        print(f"Error: User ID {DOCTOR_ID} is not a doctor account.")
        raise SystemExit(1)

    doctor.password_hash = hash_password(password)
    db.commit()

    print("\nSuccess! Doctor password has been reset.")
    print(f"Doctor account ID: {doctor.id}")
    print(f"Account role: {doctor.role}")
    print("You can now log in using your new password.")

except Exception:
    db.rollback()
    raise

finally:
    db.close()
