from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

import routers.verify as verify_module
from models import (
    PatientProfile,
    Prescription,
    PrescriptionItem,
    User,
)
from routers.patient import get_my_prescriptions
from routers.verify import verify_prescription

CODE = "a" * 64


def chain_query(result_all=None, result_first=None):
    """A mock query that survives .join/.filter/.order_by chaining."""
    q = MagicMock()
    q.join.return_value = q
    q.filter.return_value = q
    q.order_by.return_value = q
    q.all.return_value = result_all if result_all is not None else []
    q.first.return_value = result_first
    return q


def make_patient_db(prescriptions=None, items=None, doctors=None):
    db = MagicMock()
    queries = {
        PatientProfile: chain_query(result_first=SimpleNamespace(id=6)),
        Prescription: chain_query(result_all=prescriptions or []),
        PrescriptionItem: chain_query(result_all=items or []),
        User: chain_query(result_all=doctors or []),
    }

    def query_for(model, *args):
        return queries[model]

    db.query.side_effect = query_for
    return db


def patient_user():
    return SimpleNamespace(id=13, role="patient", tenant_id=1)


# ---------------- GET /patients/prescriptions ----------------

def test_doctor_cannot_read_patient_prescriptions():
    db = make_patient_db()
    doctor = SimpleNamespace(id=2, role="doctor", tenant_id=1)

    with pytest.raises(HTTPException) as exc_info:
        get_my_prescriptions(current_user=doctor, db=db)

    assert exc_info.value.status_code == 403


def test_patient_without_clinic_is_rejected():
    db = make_patient_db()
    user = SimpleNamespace(id=13, role="patient", tenant_id=None)

    with pytest.raises(HTTPException) as exc_info:
        get_my_prescriptions(current_user=user, db=db)

    assert exc_info.value.status_code == 403


def test_patient_with_no_prescriptions_gets_empty_list():
    db = make_patient_db()

    result = get_my_prescriptions(current_user=patient_user(), db=db)

    assert result == {"prescriptions": []}


def test_patient_sees_own_prescription_with_items_and_doctor_name():
    rx = SimpleNamespace(
        id=1,
        intake_session_id=5328,
        doctor_id=2,
        issued_at=datetime(2026, 11, 26, 10, 10),
        general_advice="Take after meals.",
        is_dispensed=False,
        verification_code=CODE,
    )
    item = SimpleNamespace(
        prescription_id=1,
        medication_name="Augmentin",
        dosage="625mg",
        frequency="twice daily",
        duration="5 days",
        instructions=None,
    )
    doctor = SimpleNamespace(id=2, full_name="Dr. Ahmed Khan")
    db = make_patient_db([rx], [item], [doctor])

    result = get_my_prescriptions(current_user=patient_user(), db=db)

    assert len(result["prescriptions"]) == 1
    entry = result["prescriptions"][0]
    assert entry["doctor_name"] == "Dr. Ahmed Khan"
    assert entry["verification_code"] == CODE
    assert entry["items"][0]["medication_name"] == "Augmentin"
    assert entry["items"][0]["dosage"] == "625mg"


# ---------------- GET /verify/{code} ----------------

def make_verify_db(prescription, items, doctor):
    db = MagicMock()
    queries = {
        Prescription: chain_query(result_first=prescription),
        PrescriptionItem: chain_query(result_all=items),
    }
    db.query.side_effect = lambda model, *a: queries[model]
    db.get.return_value = doctor
    return db


def make_rx(**overrides):
    base = dict(
        id=1,
        intake_session_id=5328,
        doctor_id=2,
        issued_at=datetime(2026, 11, 26, 10, 10),
        general_advice="Take after meals.",
        is_dispensed=False,
        dispensed_at=None,
        verification_code=CODE,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def make_item():
    return SimpleNamespace(
        medication_name="Augmentin",
        dosage="625mg",
        frequency="twice daily",
        duration="5 days",
        instructions=None,
    )


def test_malformed_code_returns_404():
    with pytest.raises(HTTPException) as exc_info:
        verify_prescription(code="abc", db=MagicMock())

    assert exc_info.value.status_code == 404


def test_unknown_code_returns_404():
    db = make_verify_db(None, [], None)

    with pytest.raises(HTTPException) as exc_info:
        verify_prescription(code=CODE, db=db)

    assert exc_info.value.status_code == 404


def test_matching_signature_is_valid_and_hides_patient(monkeypatch):
    monkeypatch.setattr(
        verify_module, "compute_verification_code", lambda *a, **k: CODE
    )
    db = make_verify_db(
        make_rx(), [make_item()], SimpleNamespace(full_name="Dr. Ahmed Khan")
    )

    result = verify_prescription(code=CODE, db=db)

    assert result["valid"] is True
    assert result["status"] == "active"
    assert result["doctor_name"] == "Dr. Ahmed Khan"
    assert result["items"][0]["medication_name"] == "Augmentin"
    assert "patient_name" not in result
    assert "patient_id" not in result


def test_dispensed_prescription_reports_dispensed(monkeypatch):
    monkeypatch.setattr(
        verify_module, "compute_verification_code", lambda *a, **k: CODE
    )
    rx = make_rx(is_dispensed=True, dispensed_at=datetime(2026, 11, 27))
    db = make_verify_db(rx, [make_item()], SimpleNamespace(full_name="Dr. X"))

    result = verify_prescription(code=CODE, db=db)

    assert result["valid"] is True
    assert result["status"] == "dispensed"


def test_edited_prescription_is_reported_as_tampered(monkeypatch):
    # The recomputed signature differs from the stored one,
    # which is what happens when a dose is edited in the database.
    monkeypatch.setattr(
        verify_module, "compute_verification_code", lambda *a, **k: "b" * 64
    )
    db = make_verify_db(
        make_rx(), [make_item()], SimpleNamespace(full_name="Dr. X")
    )

    result = verify_prescription(code=CODE, db=db)

    assert result["valid"] is False
    assert result["status"] == "tampered"
    assert "items" not in result


def test_missing_secret_returns_500(monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("no secret")

    monkeypatch.setattr(verify_module, "compute_verification_code", boom)
    db = make_verify_db(make_rx(), [make_item()], None)

    with pytest.raises(HTTPException) as exc_info:
        verify_prescription(code=CODE, db=db)

    assert exc_info.value.status_code == 500