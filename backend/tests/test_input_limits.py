from types import SimpleNamespace

import pytest

from dependencies import get_current_user
from main import app


@pytest.fixture
def fake_patient():
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id=1, role="patient", tenant_id=1
    )
    yield
    app.dependency_overrides.pop(get_current_user, None)


def route_path(suffix):
    matches = [
        path
        for path, ops in app.openapi()["paths"].items()
        if path.endswith(suffix) and "post" in ops
    ]
    assert matches, f"no POST route ending with {suffix}"
    return min(matches, key=len)


CASES = [
    ("/sessions", {"chief_complaint": "x" * 501}),
    ("/sessions", {"symptom_duration": "x" * 101}),
    ("/sessions/{session_id}/answer", {"answer": "x" * 2001}),
    ("/sessions/{session_id}/answer", {"answer": ""}),
    ("/sessions/{session_id}/answer", {"answer": "ok", "field": "x" * 51}),
    ("/sessions/{session_id}/medical-history", {"condition_name": "x" * 101}),
    ("/sessions/{session_id}/medical-history", {"condition_name": ""}),
    ("/sessions/{session_id}/medical-history", {"condition_name": "a", "details": "x" * 1001}),
    ("/sessions/{session_id}/medical-history", {"condition_name": "a", "history_type": "x" * 51}),
    ("/sessions/{session_id}/medications", {"medication_name": "x" * 101}),
    ("/sessions/{session_id}/medications", {"medication_name": ""}),
    ("/sessions/{session_id}/medications", {"medication_name": "a", "dosage": "x" * 101}),
    ("/sessions/{session_id}/medications", {"medication_name": "a", "frequency": "x" * 101}),
    ("/sessions/{session_id}/symptoms", {"symptom_name": "x" * 101}),
    ("/sessions/{session_id}/symptoms", {"symptom_name": ""}),
    ("/sessions/{session_id}/symptoms", {"symptom_name": "a", "duration": "x" * 101}),
    ("/sessions/{session_id}/symptoms", {"symptom_name": "a", "severity": "1" * 4}),
    ("/sessions/{session_id}/allergies", {"allergen": "x" * 101}),
    ("/sessions/{session_id}/allergies", {"allergen": ""}),
    ("/sessions/{session_id}/allergies", {"allergen": "a", "reaction": "x" * 501}),
    ("/sessions/{session_id}/family-history", {"condition_name": "x" * 101}),
    ("/sessions/{session_id}/family-history", {"condition_name": "a", "relationship_to_patient": "x" * 51}),
    ("/sessions/{session_id}/family-history", {"condition_name": "a", "details": "x" * 1001}),
]


@pytest.mark.parametrize("suffix,params", CASES)
def test_oversized_or_empty_input_is_rejected_with_422(
    api_client, fake_patient, suffix, params
):
    url = route_path(suffix).replace("{session_id}", "1")
    assert api_client.post(url, params=params).status_code == 422
