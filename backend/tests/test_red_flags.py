from services.red_flags import detect_red_flags


def test_chest_and_arm_pain_are_flagged():
    flags = detect_red_flags("heartache", "chest pain and pain in right arm")
    descriptions = [f["description"] for f in flags]
    assert "Chest pain reported" in descriptions
    assert "Arm pain together with chest symptoms" in descriptions


def test_plain_headache_is_not_flagged():
    assert detect_red_flags("headache", "pain in head") == []


def test_empty_input_gives_no_flags():
    assert detect_red_flags(None, "") == []


def test_same_flag_is_reported_once():
    flags = detect_red_flags("chest pain", "chest pain again")
    assert len([f for f in flags if f["description"] == "Chest pain reported"]) == 1

def test_fallback_result_flags_chest_pain():
    from services.gemini_service import _create_fallback_result, _fallback_summary

    text = _fallback_summary("chest pain", "2 hours", ["pain in right arm"], [], [], [])
    result = _create_fallback_result(text)
    assert result["ai_generated"] is False
    assert result["structured_data"]["red_flags"]


def test_fallback_result_without_flags_stays_none():
    from services.gemini_service import _create_fallback_result, _fallback_summary

    text = _fallback_summary("headache", "1 day", ["pain in head"], [], [], [])
    assert _create_fallback_result(text)["structured_data"] is None

    
def test_generate_without_client_flags_chest_pain(monkeypatch):
    import services.gemini_service as gemini

    monkeypatch.setattr(gemini, "client", None)
    result = gemini.generate_clinical_summary(
        "chest pain", "2 hours", ["pain in right arm"], [], [], []
    )
    assert result["ai_generated"] is False
    assert result["structured_data"]["red_flags"]


def test_past_history_alone_is_not_flagged(monkeypatch):
    import services.gemini_service as gemini

    monkeypatch.setattr(gemini, "client", None)
    result = gemini.generate_clinical_summary(
        "headache", "1 day", ["pain in head"], ["stroke in 2019"], [], []
    )
    assert result["structured_data"] is None