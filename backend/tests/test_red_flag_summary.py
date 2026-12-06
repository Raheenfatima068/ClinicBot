from services.red_flag_summary import summarise_red_flags


def test_no_flags_for_mild_session():
    result = summarise_red_flags("headache", ["pain in head"], None)
    assert result == {"has_red_flag": False, "flags": []}


def test_keyword_flag_from_complaint():
    result = summarise_red_flags("chest pain", [], None)
    assert result["has_red_flag"] is True
    assert "Chest pain reported" in result["flags"]


def test_keyword_flag_from_symptom_name():
    result = summarise_red_flags("feeling unwell", ["saans lene mein dikkat"], None)
    assert "Difficulty breathing reported" in result["flags"]


def test_flag_stored_in_ai_summary_is_included():
    data = {"red_flags": [{"description": "Possible sepsis", "evidence": "x"}]}
    result = summarise_red_flags("fever", [], data)
    assert result["has_red_flag"] is True
    assert result["flags"] == ["Possible sepsis"]


def test_same_flag_from_both_sources_is_listed_once():
    data = {"red_flags": [{"description": "Chest pain reported"}]}
    result = summarise_red_flags("chest pain", [], data)
    assert result["flags"].count("Chest pain reported") == 1


def test_bad_structured_data_is_ignored():
    assert summarise_red_flags("cough", [], "not a dict")["has_red_flag"] is False
    assert summarise_red_flags("cough", [], {"red_flags": "oops"})["has_red_flag"] is False
    assert summarise_red_flags("cough", [], {"red_flags": [None, 5, {}]})["has_red_flag"] is False


def test_none_inputs_do_not_crash():
    assert summarise_red_flags(None, None, None) == {"has_red_flag": False, "flags": []}
