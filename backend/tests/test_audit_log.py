import uuid

import pytest
from fastapi.testclient import TestClient

import services.audit_log as audit_module
from auth import hash_password
from database import SessionLocal
from main import app
from models import AuditLog, Clinic, User
from services.audit_log import log_event

client = TestClient(app)
PASSWORD = "AuditTest-Passw0rd!"


@pytest.fixture()
def people():
    tag = uuid.uuid4().hex[:8]
    db = SessionLocal()
    clinic = Clinic(name=f"Audit {tag}", slug=f"audit-{tag}")
    db.add(clinic)
    db.flush()
    made = {}
    for role in ("doctor", "admin"):
        user = User(
            full_name=f"Audit {role}",
            email=f"audit-{role}-{tag}@example.com",
            password_hash=hash_password(PASSWORD),
            role=role,
            tenant_id=clinic.id,
        )
        db.add(user)
        db.flush()
        made[role] = {"id": user.id, "email": user.email}
    clinic_id = clinic.id
    db.commit()
    db.close()

    yield made

    db = SessionLocal()
    db.query(AuditLog).filter(AuditLog.tenant_id == clinic_id).delete()
    db.query(AuditLog).filter(AuditLog.action.like("test.%")).delete()
    db.query(User).filter(User.tenant_id == clinic_id).delete()
    db.query(Clinic).filter(Clinic.id == clinic_id).delete()
    db.commit()
    db.close()


def _login(email, password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def test_log_event_writes_a_row(people):
    log_event("test.audit_helper", target_type="session", target_id=7)
    db = SessionLocal()
    row = db.query(AuditLog).filter(AuditLog.action == "test.audit_helper").first()
    db.close()
    assert row is not None
    assert row.outcome == "success"
    assert row.target_id == 7


def test_failed_login_is_logged(people):
    response = _login(people["doctor"]["email"], "wrong-password-123")
    assert response.status_code == 401
    db = SessionLocal()
    row = (
        db.query(AuditLog)
        .filter(AuditLog.user_id == people["doctor"]["id"],
                AuditLog.action == "auth.login")
        .first()
    )
    db.close()
    assert row is not None
    assert row.outcome == "failure"


def test_successful_login_is_logged(people):
    assert _login(people["doctor"]["email"]).status_code == 200
    db = SessionLocal()
    row = (
        db.query(AuditLog)
        .filter(AuditLog.user_id == people["doctor"]["id"],
                AuditLog.action == "auth.login",
                AuditLog.outcome == "success")
        .first()
    )
    db.close()
    assert row is not None


def test_admin_can_read_and_doctor_cannot(people):
    doctor_token = _login(people["doctor"]["email"]).json()["access_token"]
    admin_token = _login(people["admin"]["email"]).json()["access_token"]

    denied = client.get("/admin/audit-logs",
                        headers={"Authorization": f"Bearer {doctor_token}"})
    assert denied.status_code == 403

    allowed = client.get("/admin/audit-logs",
                         headers={"Authorization": f"Bearer {admin_token}"})
    assert allowed.status_code == 200
    assert "items" in allowed.json()


def test_no_token_is_rejected(people):
    assert client.get("/admin/audit-logs").status_code in (401, 403)


def test_logging_failure_does_not_raise(monkeypatch):
    def boom():
        raise RuntimeError("database down")

    monkeypatch.setattr(audit_module, "SessionLocal", boom)
    log_event("test.should_not_raise")