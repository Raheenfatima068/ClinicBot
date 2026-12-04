from services.safety_check import check_prescription


def test_penicillin_allergy_flags_augmentin():
    warnings = check_prescription(["Augmentin 625mg"], ["Penicillin"], [])
    assert any(w["severity"] == "high" and w["type"] == "allergy" for w in warnings)


def test_safe_prescription_has_no_warnings():
    assert check_prescription(["Paracetamol 500mg"], ["Penicillin"], []) == []


def test_cephalosporin_is_moderate_for_penicillin_allergy():
    warnings = check_prescription(["Cefixime"], ["Penicillin"], [])
    assert warnings and warnings[0]["severity"] == "moderate"


def test_duplicate_current_medication():
    warnings = check_prescription(["Metformin 500mg"], [], ["Metformin"])
    assert warnings and warnings[0]["type"] == "duplicate"


def test_warfarin_nsaid_interaction():
    warnings = check_prescription(["Brufen"], [], ["Warfarin"])
    assert any(w["type"] == "interaction" for w in warnings)

BRANDS = [
    {"brand_name": "Panadol", "ingredient": "paracetamol"},
    {"brand_name": "Calpol", "ingredient": "paracetamol"},
]


def test_two_brands_of_the_same_ingredient_are_a_duplicate():
    warnings = check_prescription(["Calpol"], [], ["Panadol"], brands=BRANDS)
    assert [w["type"] for w in warnings] == ["duplicate"]


def test_ingredient_allergy_flags_a_brand():
    warnings = check_prescription(["Panadol"], ["paracetamol"], [], brands=BRANDS)
    assert warnings[0]["type"] == "allergy"
    assert warnings[0]["severity"] == "high"


def test_same_brand_gives_a_single_duplicate_warning():
    warnings = check_prescription(["Panadol 500mg"], [], ["Panadol"], brands=BRANDS)
    assert len(warnings) == 1


def test_without_brands_the_old_behaviour_is_unchanged():
    assert check_prescription(["Calpol"], [], ["Panadol"]) == []


def test_brands_helper_returns_name_and_ingredient():
    from types import SimpleNamespace

    from routers.prescriptions import _brands

    class FakeDB:
        def query(self, model):
            return [SimpleNamespace(brand_name="Calpol", ingredient="paracetamol")]

    assert _brands(FakeDB()) == [
        {"brand_name": "Calpol", "ingredient": "paracetamol"}
    ]


def test_brand_followed_directly_by_a_dose_is_still_matched():
    warnings = check_prescription(["Calpol250mg"], [], ["Panadol"], brands=BRANDS)
    assert [w["type"] for w in warnings] == ["duplicate"]


def test_brand_followed_directly_by_a_dose_is_still_matched():
    warnings = check_prescription(["Calpol250mg"], [], ["Panadol"], brands=BRANDS)
    assert [w["type"] for w in warnings] == ["duplicate"]
