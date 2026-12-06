from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

import routers.doctor as doctor_module
import routers.pharmacy as pharmacy_module
import routers.prescriptions as rx
from models import (
    Allergy, ClinicalSummary, IntakeSession, Medication, MedicineBrand,
    PatientAllergy, PatientMedication, Prescription, PrescriptionItem,
)
from routers.pharmacy import dispense_prescription
from schemas import ClinicalSummaryReview

CODE = "a" * 64
DOCTOR = SimpleNamespace(id=2, role="doctor", tenant_id=1)


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("PRESCRIPTION_SECRET", "audit-actions-test-secret")


@pytest.fixture
def recorder(monkeypatch):
    calls = []

    def fake_log_event(action, **kwargs):
        calls.append((action, kwargs))

    monkeypatch.setattr(doctor_module, "log_event", fake_log_event)
    monkeypatch.setattr(pharmacy_module, "log_event", fake_log_event)
    monkeypatch.setattr(rx, "log_event", fake_log_event)
    return calls


# ---------------- pharmacy: dispense ----------------

def _chain_query(result_all=None, result_first=None):
    q = MagicMock()
    q.filter.return_value = q
    q.order_by.return_value = q
    q.with_for_update.return_value = q
    q.all.return_value = result_all if result_all is not None else []
    q.first.return_value = result_first
    return q


def _pharmacy_db(prescription):
    db = MagicMock()
    item = SimpleNamespace(
        medication_name="Augmentin",
        dosage="625mg",
        frequency="twice daily",
        duration="5 days",
        instructions=None,
    )
    queries = {
        Prescription: _chain_query(result_first=prescription),
        PrescriptionItem: _chain_query(result_all=[item]),
    }
    db.query.side_effect = lambda model, *a: queries[model]
    return db


def _make_rx(**overrides):
    base = dict(
        id=1,
        intake_session_id=5328,
        doctor_id=2,
        issued_at=datetime(2026, 11, 26, 10, 10),
        verification_code=CODE,
        is_dispensed=False,
        dispensed_at=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _pharmacist():
    return SimpleNamespace(id=17, role="pharmacist", tenant_id=1)


@pytest.fixture
def valid_signature(monkeypatch):
    monkeypatch.setattr(
        pharmacy_module, "compute_verification_code", lambda *a, **k: CODE
    )


def test_dispense_is_logged(recorder, valid_signature):
    dispense_prescription(
        code=CODE, current_user=_pharmacist(), db=_pharmacy_db(_make_rx())
    )
    assert len(recorder) == 1
    action, kw = recorder[0]
    assert action == "prescription.dispense"
    assert kw["target_type"] == "prescription"
    assert kw["target_id"] == 1
    assert kw["user"].role == "pharmacist"


def test_refused_dispense_logs_nothing(recorder, valid_signature):
    doctor = SimpleNamespace(id=2, role="doctor", tenant_id=1)
    with pytest.raises(HTTPException) as exc_info:
        dispense_prescription(
            code=CODE, current_user=doctor, db=_pharmacy_db(_make_rx())
        )
    assert exc_info.value.status_code == 403

    with pytest.raises(HTTPException) as exc_info:
        dispense_prescription(
            code=CODE,
            current_user=_pharmacist(),
            db=_pharmacy_db(_make_rx(is_dispensed=True)),
        )
    assert exc_info.value.status_code == 409
    assert recorder == []


# ---------------- prescriptions: issue ----------------

def _chain(first=None, rows=()):
    q = MagicMock()
    q.join.return_value = q
    q.filter.return_value = q
    q.first.return_value = first
    q.__iter__ = lambda self: iter(list(rows))
    return q


def _rx_db(review_status="reviewed"):
    queries = {
        IntakeSession: _chain(first=SimpleNamespace(id=1, patient_id=6)),
        ClinicalSummary: _chain(first=SimpleNamespace(review_status=review_status)),
        Prescription: _chain(first=None),
        PatientAllergy: _chain(rows=[]),
        Allergy: _chain(rows=[]),
        PatientMedication: _chain(rows=[]),
        Medication: _chain(rows=[]),
        MedicineBrand: _chain(rows=[]),
    }
    db = MagicMock()
    db.query.side_effect = lambda model, *a: queries[model]
    return db


def _issue(db):
    d = {
        "medication_name": "Amoxicillin",
        "dosage": "500 mg",
        "frequency": "3 times daily",
        "duration": "7 days",
        "instructions": "After food",
    }
    item = SimpleNamespace(**d, model_dump=lambda: dict(d))
    data = SimpleNamespace(
        items=[item], general_advice="Rest", acknowledge_warnings=False
    )
    return rx.issue_prescription(
        session_id=1, data=data, current_user=DOCTOR, db=db
    )


def test_issue_is_logged(recorder, monkeypatch):
    monkeypatch.setattr(rx, "check_prescription", lambda *a, **k: [])
    _issue(_rx_db())
    assert len(recorder) == 1
    action, kw = recorder[0]
    assert action == "prescription.issue"
    assert kw["target_type"] == "session"
    assert kw["target_id"] == 1
    assert kw["user"].id == 2


def test_refused_issue_logs_nothing(recorder, monkeypatch):
    monkeypatch.setattr(rx, "check_prescription", lambda *a, **k: [])
    with pytest.raises(HTTPException) as exc_info:
        _issue(_rx_db(review_status="pending"))
    assert exc_info.value.status_code == 409
    assert recorder == []


# ---------------- doctor: summary review ----------------

def _review_setup(session_exists=True):
    db = MagicMock()
    session_record = SimpleNamespace(id=10)
    summary_record = SimpleNamespace(
        id=20,
        intake_session_id=10,
        summary="Test clinical summary",
        review_status="pending",
        doctor_notes=None,
        structured_data=None,
        created_at=datetime(2026, 10, 1),
        updated_at=None,
    )

    session_query = MagicMock()
    session_query.join.return_value = session_query
    session_query.filter.return_value = session_query
    session_query.first.return_value = session_record if session_exists else None

    summary_query = MagicMock()
    summary_query.filter.return_value = summary_query
    summary_query.first.return_value = summary_record

    def query_for_model(model):
        if model is IntakeSession:
            return session_query
        if model is ClinicalSummary:
            return summary_query
        raise AssertionError(f"Unexpected model queried: {model}")

    db.query.side_effect = query_for_model
    doctor = SimpleNamespace(id=5, role="doctor", tenant_id=1)
    return db, doctor


def _review_request():
    return ClinicalSummaryReview(
        review_status="reviewed",
        doctor_notes="Reviewed the patient intake information.",
    )


def test_review_is_logged(recorder):
    db, doctor = _review_setup()
    doctor_module.review_doctor_session(
        session_id=10, review_data=_review_request(), current_user=doctor, db=db
    )
    assert len(recorder) == 1
    action, kw = recorder[0]
    assert action == "summary.review"
    assert kw["target_type"] == "session"
    assert kw["target_id"] == 10
    assert kw["user"].id == 5


def test_review_of_missing_session_logs_nothing(recorder):
    db, doctor = _review_setup(session_exists=False)
    with pytest.raises(HTTPException):
        doctor_module.review_doctor_session(
            session_id=10, review_data=_review_request(), current_user=doctor, db=db
        )
    assert recorder == []