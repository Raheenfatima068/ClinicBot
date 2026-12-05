from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

import routers.patient_history as history_module
from models import (
    ClinicalSummary,
    IntakeSession,
    PatientAllergy,
    PatientMedicalHistory,
    PatientMedication,
    Prescription,
    PrescriptionItem,
)
from routers.patient_history import get_patient_history


def chain_query(result_all=None):
    """A mock query that survives .filter/.order_by/.limit chaining."""
    q = MagicMock()
    q.filter.return_value = q
    q.order_by.return_value = q
    q.limit.return_value = q
    q.all.return_value = result_all if result_all is not None else []
    return q


def make_db(
    histories=None,
    medications=None,
    allergies=None,
    past_sessions=None,
    summaries=None,
    prescriptions=None,
    items=None,
):
    db = MagicMock()
    queries = {
        PatientMedicalHistory: chain_query(histories),
        PatientMedication: chain_query(medications),
        PatientAllergy: chain_query(allergies),
        IntakeSession: chain_query(past_sessions),
        ClinicalSummary: chain_query(summaries),
        Prescription: chain_query(prescriptions),
        PrescriptionItem: chain_query(items),
    }
    db.query.side_effect = lambda model, *a: queries[model]
    return db, queries


def doctor_user():
    return SimpleNamespace(id=2, role="doctor", tenant_id=1)


@pytest.fixture(autouse=True)
def assigned_session(monkeypatch):
    """The open session belongs to patient 6 and is assigned to the doctor."""
    session = SimpleNamespace(id=5334, patient_id=6)
    monkeypatch.setattr(
        history_module, "_get_doctor_session", lambda db, sid, doctor: session
    )
    return session


def test_patient_cannot_read_history():
    db, _ = make_db()
    patient = SimpleNamespace(id=13, role="patient", tenant_id=1)

    with pytest.raises(HTTPException) as exc_info:
        get_patient_history(session_id=5334, current_user=patient, db=db)

    assert exc_info.value.status_code == 403


def test_unassigned_doctor_gets_404(monkeypatch):
    def not_assigned(db, sid, doctor):
        raise HTTPException(status_code=404, detail="Session not found.")

    monkeypatch.setattr(history_module, "_get_doctor_session", not_assigned)
    db, _ = make_db()

    with pytest.raises(HTTPException) as exc_info:
        get_patient_history(session_id=5334, current_user=doctor_user(), db=db)

    assert exc_info.value.status_code == 404


def test_new_patient_has_empty_history():
    db, _ = make_db()

    result = get_patient_history(
        session_id=5334, current_user=doctor_user(), db=db
    )

    assert result["baseline"] == {
        "allergies": [],
        "medical_history": [],
        "medications": [],
    }
    assert result["past_visits"] == []


def test_baseline_lists_allergy_condition_and_medicine():
    db, _ = make_db(
        allergies=[SimpleNamespace(allergen="Penicillin", reaction="Rash")],
        histories=[
            SimpleNamespace(
                condition_name="Migraine",
                details=None,
                history_type="condition",
            )
        ],
        medications=[
            SimpleNamespace(
                medication_name="Paracetamol",
                dosage="500mg",
                frequency="as needed",
            )
        ],
    )

    result = get_patient_history(
        session_id=5334, current_user=doctor_user(), db=db
    )

    baseline = result["baseline"]
    assert baseline["allergies"] == [
        {"allergen": "Penicillin", "reaction": "Rash"}
    ]
    assert baseline["medical_history"][0]["condition_name"] == "Migraine"
    assert baseline["medications"][0]["medication_name"] == "Paracetamol"


def test_past_visit_includes_prescription_and_severity():
    past = SimpleNamespace(
        id=5328,
        created_at=datetime(2026, 11, 21),
        chief_complaint="headache",
        symptom_duration="3 days",
    )
    summary = SimpleNamespace(
        intake_session_id=5328,
        review_status="reviewed",
        structured_data={"overall_severity": "moderate"},
    )
    rx = SimpleNamespace(
        id=1,
        intake_session_id=5328,
        issued_at=datetime(2026, 11, 26),
        is_dispensed=False,
    )
    item = SimpleNamespace(
        prescription_id=1,
        medication_name="Augmentin",
        dosage="625mg",
        frequency="twice daily",
        duration="5 days",
    )
    db, _ = make_db(
        past_sessions=[past],
        summaries=[summary],
        prescriptions=[rx],
        items=[item],
    )

    result = get_patient_history(
        session_id=5334, current_user=doctor_user(), db=db
    )

    visit = result["past_visits"][0]
    assert visit["session_id"] == 5328
    assert visit["chief_complaint"] == "headache"
    assert visit["review_status"] == "reviewed"
    assert visit["severity"] == "moderate"
    assert visit["prescription"]["is_dispensed"] is False
    assert visit["prescription"]["items"][0]["medication_name"] == "Augmentin"


def test_past_visit_without_summary_or_prescription_has_nulls():
    past = SimpleNamespace(
        id=5327,
        created_at=datetime(2026, 11, 20),
        chief_complaint=None,
        symptom_duration=None,
    )
    db, _ = make_db(past_sessions=[past])

    result = get_patient_history(
        session_id=5334, current_user=doctor_user(), db=db
    )

    visit = result["past_visits"][0]
    assert visit["review_status"] is None
    assert visit["severity"] is None
    assert visit["prescription"] is None


def test_non_dict_structured_data_gives_no_severity():
    past = SimpleNamespace(
        id=5319,
        created_at=datetime(2026, 11, 18),
        chief_complaint="leg pain",
        symptom_duration="3 days",
    )
    summary = SimpleNamespace(
        intake_session_id=5319,
        review_status="pending",
        structured_data=None,
    )
    db, _ = make_db(past_sessions=[past], summaries=[summary])

    result = get_patient_history(
        session_id=5334, current_user=doctor_user(), db=db
    )

    assert result["past_visits"][0]["severity"] is None
    assert result["past_visits"][0]["review_status"] == "pending"