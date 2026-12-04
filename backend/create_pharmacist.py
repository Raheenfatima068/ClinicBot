from getpass import getpass

from auth import hash_password
from database import SessionLocal
from models import User

DOCTOR_ID_FOR_CLINIC = 2

print("\n=== ClinicBot Pharmacist Account ===")

full_name = input("Pharmacist full name: ").strip()
email = input("Pharmacist email: ").strip().lower()

if not full_name or "@" not in email:
    print("Error: a name and a valid email are required.")
    raise SystemExit(1)

password = getpass("Password: ")
confirm = getpass("Confirm password: ")

if password != confirm:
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
    if db.query(User).filter(User.email == email).first():
        print("Error: that email is already registered.")
        raise SystemExit(1)

    doctor = db.query(User).filter(User.id == DOCTOR_ID_FOR_CLINIC).first()
    if doctor is None:
        print(f"Error: user {DOCTOR_ID_FOR_CLINIC} not found.")
        raise SystemExit(1)

    pharmacist = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(password),
        role="pharmacist",
        tenant_id=doctor.tenant_id,
    )
    db.add(pharmacist)
    db.commit()
    db.refresh(pharmacist)

    print(f"\nCreated pharmacist account ID {pharmacist.id} ({pharmacist.email}).")
except Exception:
    db.rollback()
    raise
finally:
    db.close()