from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

import routers.prescriptions as rx
from models import (
    Allergy, ClinicalSummary, IntakeSession, Medication, MedicineBrand,
    PatientAllergy, PatientMedication, Prescription,
)

DOCTOR = SimpleNamespace(id=2, role="doctor", tenant_id=1)
PATIENT = SimpleNamespace(id=13, role="patient", tenant_id=1)
WARNING = {"type": "allergy", "message": "Patient is allergic to penicillin."}


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("PRESCRIPTION_SECRET", "router-test-secret")


def chain(first=None, rows=()):
    q = MagicMock()
    q.join.return_value = q
    q.filter.return_value = q
    q.first.return_value = first
    q.__iter__ = lambda self: iter(list(rows))
    return q


def make_db(
    has_session=True,
    has_summary=True,
    review_status="reviewed",
    existing=None,
    patient_allergies=(),
    session_allergies=(),
    patient_meds=(),
    session_meds=(),
    brands=(),
):
    sess = SimpleNamespace(id=1, patient_id=6) if has_session else None
    summ = SimpleNamespace(review_status=review_status) if has_summary else None
    queries = {
        IntakeSession: chain(first=sess),
        ClinicalSummary: chain(first=summ),
        Prescription: chain(first=existing),
        PatientAllergy: chain(rows=[SimpleNamespace(allergen=a) for a in patient_allergies]),
        Allergy: chain(rows=[SimpleNamespace(allergen=a) for a in session_allergies]),
        PatientMedication: chain(rows=[SimpleNamespace(medication_name=m) for m in patient_meds]),
        Medication: chain(rows=[SimpleNamespace(medication_name=m) for m in session_meds]),
        MedicineBrand: chain(rows=[SimpleNamespace(brand_name=b, ingredient=i) for b, i in brands]),
    }
    db = MagicMock()
    db.query.side_effect = lambda model, *a: queries[model]
    return db


def make_item(name="Amoxicillin"):
    d = {
        "medication_name": name,
        "dosage": "500 mg",
        "frequency": "3 times daily",
        "duration": "7 days",
        "instructions": "After food",
    }
    return SimpleNamespace(**d, model_dump=lambda: dict(d))


def issue(db, ack=False):
    data = SimpleNamespace(
        items=[make_item()], general_advice="Rest", acknowledge_warnings=ack
    )
    return rx.issue_prescription(
        session_id=1, data=data, current_user=DOCTOR, db=db
    )


def no_warnings(monkeypatch):
    monkeypatch.setattr(rx, "check_prescription", lambda *a, **k: [])


def with_warning(monkeypatch):
    monkeypatch.setattr(rx, "check_prescription", lambda *a, **k: [WARNING])


# ---------------- access control ----------------

def test_non_doctor_gets_403_on_every_endpoint():
    data = SimpleNamespace(items=[make_item()], general_advice=None, acknowledge_warnings=False)
    with pytest.raises(HTTPException) as e1:
        rx.check_prescription_safety(1, data, PATIENT, make_db())
    with pytest.raises(HTTPException) as e2:
        rx.issue_prescription(1, data, PATIENT, make_db())
    with pytest.raises(HTTPException) as e3:
        rx.get_prescription(1, PATIENT, make_db())
    assert e1.value.status_code == e2.value.status_code == e3.value.status_code == 403


# ---------------- helpers ----------------

def test_safety_context_merges_and_removes_duplicates():
    db = make_db(
        patient_allergies=["Penicillin", "Latex"],
        session_allergies=["Penicillin"],
        patient_meds=["Warfarin"],
        session_meds=["Warfarin", "Aspirin"],
    )
    allergies, meds = rx._safety_context(db, SimpleNamespace(id=1, patient_id=6))
    assert allergies == ["Penicillin", "Latex"]
    assert meds == ["Warfarin", "Aspirin"]


def test_brands_returns_brand_and_ingredient():
    db = make_db(brands=[("Panadol", "paracetamol")])
    assert rx._brands(db) == [{"brand_name": "Panadol", "ingredient": "paracetamol"}]


# ---------------- live safety check ----------------

def test_check_reports_warnings_and_passes_brands(monkeypatch):
    seen = {}

    def fake(names, allergies, meds, brands=None):
        seen["names"], seen["allergies"], seen["brands"] = names, allergies, brands
        return [WARNING]

    monkeypatch.setattr(rx, "check_prescription", fake)
    db = make_db(patient_allergies=["Penicillin"], brands=[("Panadol", "paracetamol")])
    data = SimpleNamespace(items=[make_item()])

    result = rx.check_prescription_safety(1, data, DOCTOR, db)

    assert result == {"has_warnings": True, "warnings": [WARNING]}
    assert seen["names"] == ["Amoxicillin"]
    assert seen["allergies"] == ["Penicillin"]
    assert seen["brands"] == [{"brand_name": "Panadol", "ingredient": "paracetamol"}]


def test_check_with_no_warnings(monkeypatch):
    no_warnings(monkeypatch)
    data = SimpleNamespace(items=[make_item()])
    result = rx.check_prescription_safety(1, data, DOCTOR, make_db())
    assert result == {"has_warnings": False, "warnings": []}


def test_check_unassigned_session_returns_404():
    data = SimpleNamespace(items=[make_item()])
    with pytest.raises(HTTPException) as exc:
        rx.check_prescription_safety(1, data, DOCTOR, make_db(has_session=False))
    assert exc.value.status_code == 404


# ---------------- issue prescription: rejections ----------------

def test_issue_unassigned_session_returns_404(monkeypatch):
    no_warnings(monkeypatch)
    db = make_db(has_session=False)
    with pytest.raises(HTTPException) as exc:
        issue(db)
    assert exc.value.status_code == 404
    db.rollback.assert_called_once()


def test_issue_without_summary_returns_404(monkeypatch):
    no_warnings(monkeypatch)
    with pytest.raises(HTTPException) as exc:
        issue(make_db(has_summary=False))
    assert exc.value.status_code == 404


def test_issue_before_review_returns_409(monkeypatch):
    no_warnings(monkeypatch)
    db = make_db(review_status="pending")
    with pytest.raises(HTTPException) as exc:
        issue(db)
    assert exc.value.status_code == 409
    db.add.assert_not_called()


def test_issue_duplicate_returns_409(monkeypatch):
    no_warnings(monkeypatch)
    db = make_db(existing=SimpleNamespace(id=9))
    with pytest.raises(HTTPException) as exc:
        issue(db)
    assert exc.value.status_code == 409
    db.add.assert_not_called()


def test_issue_unacknowledged_warnings_returns_409(monkeypatch):
    with_warning(monkeypatch)
    db = make_db()
    with pytest.raises(HTTPException) as exc:
        issue(db, ack=False)
    assert exc.value.status_code == 409
    assert exc.value.detail["warnings"] == [WARNING]
    db.add.assert_not_called()


# ---------------- issue prescription: success ----------------

def test_issue_success_signs_and_saves(monkeypatch):
    no_warnings(monkeypatch)
    db = make_db()

    result = issue(db)

    assert len(result["verification_code"]) == 64
    assert result["session_id"] == 1
    assert result["warnings_overridden"] == []
    assert result["items"][0]["medication_name"] == "Amoxicillin"
    assert db.add.call_count == 1
    db.commit.assert_called_once()


def test_issue_with_acknowledged_warning_records_override(monkeypatch):
    with_warning(monkeypatch)
    db = make_db()

    result = issue(db, ack=True)

    assert result["warnings_overridden"] == [WARNING]
    assert db.add.call_count == 2
    db.commit.assert_called_once()


# ---------------- issue prescription: failures ----------------

def test_issue_missing_secret_returns_500(monkeypatch):
    no_warnings(monkeypatch)
    monkeypatch.delenv("PRESCRIPTION_SECRET", raising=False)
    db = make_db()
    with pytest.raises(HTTPException) as exc:
        issue(db)
    assert exc.value.status_code == 500
    db.add.assert_not_called()
    db.rollback.assert_called_once()


def test_issue_integrity_error_returns_409(monkeypatch):
    no_warnings(monkeypatch)
    db = make_db()
    db.commit.side_effect = IntegrityError("stmt", {}, Exception("duplicate"))
    with pytest.raises(HTTPException) as exc:
        issue(db)
    assert exc.value.status_code == 409
    db.rollback.assert_called_once()


def test_issue_database_error_returns_500(monkeypatch):
    no_warnings(monkeypatch)
    db = make_db()
    db.commit.side_effect = SQLAlchemyError("boom")
    with pytest.raises(HTTPException) as exc:
        issue(db)
    assert exc.value.status_code == 500
    db.rollback.assert_called_once()


# ---------------- get prescription ----------------

def test_get_prescription_not_issued_returns_404():
    with pytest.raises(HTTPException) as exc:
        rx.get_prescription(1, DOCTOR, make_db())
    assert exc.value.status_code == 404


def test_get_prescription_returns_serialized_record():
    stored = SimpleNamespace(
        id=9,
        intake_session_id=1,
        verification_code="a" * 64,
        general_advice="Rest",
        issued_at=datetime(2026, 12, 4, tzinfo=timezone.utc),
        is_dispensed=False,
        items=[make_item()],
    )
    result = rx.get_prescription(1, DOCTOR, make_db(existing=stored))
    assert result["id"] == 9
    assert result["verification_code"] == "a" * 64
    assert result["items"][0]["dosage"] == "500 mg"
