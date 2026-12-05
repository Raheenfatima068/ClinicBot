from services.red_flags import RED_FLAG_KEYWORDS, detect_red_flags


def descriptions(*texts):
    return [f["description"] for f in detect_red_flags(*texts)]


def test_original_keywords_keep_their_descriptions():
    assert RED_FLAG_KEYWORDS["chest pain"] == "Chest pain reported"
    assert RED_FLAG_KEYWORDS["severe headache"] == "Severe headache reported"
    assert RED_FLAG_KEYWORDS["suicid"] == "Suicidal thoughts reported"


def test_roman_urdu_chest_pain_is_flagged():
    assert "Chest pain reported" in descriptions("mujhe seene mein dard hai")


def test_urdu_script_chest_pain_is_flagged():
    assert "Chest pain reported" in descriptions("مجھے سینے میں درد ہے")


def test_urdu_and_roman_urdu_breathing_are_flagged():
    assert "Difficulty breathing reported" in descriptions("saans lene mein dikkat")
    assert "Difficulty breathing reported" in descriptions("سانس لینے میں دشواری")


def test_english_variants_are_flagged():
    assert "Loss of consciousness reported" in descriptions("he passed out")
    assert "Difficulty breathing reported" in descriptions("cannot breathe properly")
    assert "Possible poisoning or overdose" in descriptions("took an overdose")
    assert "Suicidal thoughts reported" in descriptions("I want to die")


def test_mixed_languages_give_one_flag_per_concern():
    flags = descriptions("chest pain", "seene mein dard", "سینے میں درد")
    assert flags.count("Chest pain reported") == 1


def test_mild_roman_urdu_is_not_flagged():
    assert detect_red_flags("sar mein dard", "halka bukhar", "khansi") == []


def test_flag_dict_shape_is_unchanged():
    flag = detect_red_flags("behosh")[0]
    assert set(flag) == {"description", "evidence", "source_question"}
    assert flag["evidence"] == "behosh"
