from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from routers.medicine_suggestions import medicine_suggestions
from services.medicine_suggestions import build_suggestions

CONDITIONS = [
    {
        "condition_label": "Suspected bacterial infection",
        "keywords": "throat infection, ear pain",
        "ingredient": "amoxicillin + clavulanic acid",
        "note": None,
        "reviewed_by": "Dr Test",
    },
    {
        "condition_label": "Fever or mild pain",
        "keywords": "fever, headache",
        "ingredient": "paracetamol",
        "note": None,
        "reviewed_by": "Dr Test",
    },
    {
        "condition_label": "Unreviewed row",
        "keywords": "cough",
        "ingredient": "cetirizine",
        "note": None,
        "reviewed_by": None,
    },
    {
        "condition_label": "Pain with aspirin",
        "keywords": "toothache",
        "ingredient": "aspirin",
        "note": None,
        "reviewed_by": "Dr Test",
    },
]

BRANDS = [
    {"brand_name": "Augmentin", "ingredient": "amoxicillin + clavulanic acid", "form": "tablet"},
    {"brand_name": "Panadol", "ingredient": "paracetamol", "form": "tablet"},
    {"brand_name": "Calpol", "ingredient": "paracetamol", "form": "suspension"},
    {"brand_name": "Disprin", "ingredient": "aspirin", "form": "tablet"},
]


def run(text, age=30, allergies=None, meds=None):
    return build_suggestions(text, age, CONDITIONS, BRANDS, allergies or [], meds or [])


def test_reviewed_condition_matches_and_lists_brand():
    result = run("I have had a fever for two days")
    assert [r["condition"] for r in result] == ["Fever or mild pain"]
    option = result[0]["options"][0]
    assert option["brand_name"] == "Panadol"
    assert option["flagged"] is False
    assert option["reviewed_by"] == "Dr Test"


def test_unreviewed_rows_never_appear():
    assert run("persistent cough") == []


def test_no_match_returns_empty_list():
    assert run("sprained ankle") == []


def test_keywords_match_whole_words_only():
    assert run("clear painful skin") == []


def test_allergy_conflict_is_flagged_but_still_shown():
    result = run("throat infection", allergies=["Penicillin"])
    option = result[0]["options"][0]
    assert option["brand_name"] == "Augmentin"
    assert option["flagged"] is True
    assert option["warnings"][0]["type"] == "allergy"


def test_aspirin_is_flagged_for_a_child():
    result = run("toothache", age=10)
    option = result[0]["options"][0]
    assert option["flagged"] is True
    assert any(w["type"] == "age" for w in option["warnings"])


def test_patient_cannot_use_the_doctor_route():
    patient = SimpleNamespace(role="patient")
    with pytest.raises(HTTPException) as error:
        medicine_suggestions(session_id=1, current_user=patient, db=None)
    assert error.value.status_code == 403

def test_brand_the_patient_takes_is_matched_to_its_ingredient():
    result = run("fever", meds=["panadol"])
    options = {o["brand_name"]: o for o in result[0]["options"]}
    assert options["Panadol"]["flagged"] is True
    assert options["Calpol"]["flagged"] is True
