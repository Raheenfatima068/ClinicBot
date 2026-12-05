from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

import routers.pharmacy as pharmacy_module
from models import Prescription, PrescriptionItem
from routers.pharmacy import dispense_prescription

CODE = "a" * 64


def chain_query(result_all=None, result_first=None):
    q = MagicMock()
    q.filter.return_value = q
    q.order_by.return_value = q
    q.with_for_update.return_value = q
    q.all.return_value = result_all if result_all is not None else []
    q.first.return_value = result_first
    return q


def make_db(prescription):
    db = MagicMock()
    item = SimpleNamespace(
        medication_name="Augmentin",
        dosage="625mg",
        frequency="twice daily",
        duration="5 days",
        instructions=None,
    )
    queries = {
        Prescription: chain_query(result_first=prescription),
        PrescriptionItem: chain_query(result_all=[item]),
    }
    db.query.side_effect = lambda model, *a: queries[model]
    return db


def make_rx(**overrides):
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


def pharmacist():
    return SimpleNamespace(id=17, role="pharmacist", tenant_id=1)


@pytest.fixture(autouse=True)
def valid_signature(monkeypatch):
    monkeypatch.setattr(
        pharmacy_module, "compute_verification_code", lambda *a, **k: CODE
    )


def test_doctor_cannot_dispense():
    doctor = SimpleNamespace(id=2, role="doctor", tenant_id=1)

    with pytest.raises(HTTPException) as exc_info:
        dispense_prescription(code=CODE, current_user=doctor, db=make_db(make_rx()))

    assert exc_info.value.status_code == 403


def test_malformed_code_returns_404():
    with pytest.raises(HTTPException) as exc_info:
        dispense_prescription(code="abc", current_user=pharmacist(), db=MagicMock())

    assert exc_info.value.status_code == 404


def test_unknown_code_returns_404():
    with pytest.raises(HTTPException) as exc_info:
        dispense_prescription(code=CODE, current_user=pharmacist(), db=make_db(None))

    assert exc_info.value.status_code == 404


def test_successful_dispense_marks_prescription_used():
    rx = make_rx()
    db = make_db(rx)

    result = dispense_prescription(code=CODE, current_user=pharmacist(), db=db)

    assert result["status"] == "dispensed"
    assert rx.is_dispensed is True
    assert rx.dispensed_at is not None
    db.commit.assert_called_once()


def test_second_dispense_is_refused():
    rx = make_rx(is_dispensed=True)
    db = make_db(rx)

    with pytest.raises(HTTPException) as exc_info:
        dispense_prescription(code=CODE, current_user=pharmacist(), db=db)

    assert exc_info.value.status_code == 409
    db.commit.assert_not_called()


def test_tampered_prescription_cannot_be_dispensed(monkeypatch):
    monkeypatch.setattr(
        pharmacy_module, "compute_verification_code", lambda *a, **k: "b" * 64
    )
    rx = make_rx()
    db = make_db(rx)

    with pytest.raises(HTTPException) as exc_info:
        dispense_prescription(code=CODE, current_user=pharmacist(), db=db)

    assert exc_info.value.status_code == 409
    assert rx.is_dispensed is False
    db.commit.assert_not_called()