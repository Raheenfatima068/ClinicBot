from datetime import datetime, timedelta, timezone

import pytest

from services.prescription_security import compute_verification_code

ITEMS = [
    {
        "medication_name": "Amoxicillin",
        "dosage": "500 mg",
        "frequency": "3 times daily",
        "duration": "7 days",
        "instructions": "After food",
    }
]
ISSUED = datetime(2026, 12, 4, 10, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setenv("PRESCRIPTION_SECRET", "test-secret-one")


def code(session=1, doctor=2, items=None, issued=ISSUED):
    return compute_verification_code(
        session, doctor, ITEMS if items is None else items, issued
    )


def test_code_is_64_char_hex():
    c = code()
    assert len(c) == 64
    int(c, 16)


def test_same_input_gives_same_code():
    assert code() == code()


@pytest.mark.parametrize(
    "field,value",
    [
        ("medication_name", "Ibuprofen"),
        ("dosage", "1000 mg"),
        ("frequency", "once daily"),
        ("duration", "14 days"),
        ("instructions", "Before food"),
    ],
)
def test_changing_any_item_field_changes_code(field, value):
    tampered = [{**ITEMS[0], field: value}]
    assert code(items=tampered) != code()


def test_changing_session_or_doctor_changes_code():
    assert code(session=99) != code()
    assert code(doctor=99) != code()


def test_changing_issue_time_changes_code():
    assert code(issued=ISSUED + timedelta(seconds=1)) != code()


def test_same_instant_in_other_timezone_gives_same_code():
    pk = timezone(timedelta(hours=5))
    assert code(issued=ISSUED.astimezone(pk)) == code()


def test_adding_or_reordering_items_changes_code():
    second = {**ITEMS[0], "medication_name": "Paracetamol"}
    assert code(items=ITEMS + [second]) != code()
    assert code(items=[second, ITEMS[0]]) != code(items=[ITEMS[0], second])


def test_extra_keys_do_not_affect_code():
    assert code(items=[{**ITEMS[0], "note": "ignored"}]) == code()


def test_different_secret_gives_different_code(monkeypatch):
    original = code()
    monkeypatch.setenv("PRESCRIPTION_SECRET", "test-secret-two")
    assert code() != original


@pytest.mark.parametrize("value", ["", "   "])
def test_missing_or_blank_secret_raises(monkeypatch, value):
    monkeypatch.setenv("PRESCRIPTION_SECRET", value)
    with pytest.raises(RuntimeError):
        code()


def test_unset_secret_raises(monkeypatch):
    monkeypatch.delenv("PRESCRIPTION_SECRET", raising=False)
    with pytest.raises(RuntimeError):
        code()
