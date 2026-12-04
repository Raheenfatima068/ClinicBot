"""Keyword safety net for red-flag symptoms.

This is NOT a diagnosis. It only marks text that a doctor should look at first.
An empty result does not mean the patient is safe.
"""

RED_FLAG_KEYWORDS = {
    "chest pain": "Chest pain reported",
    "heartache": "Possible chest or cardiac pain reported",
    "pain in right arm": "Arm pain together with chest symptoms",
    "pain in left arm": "Arm pain together with chest symptoms",
    "shortness of breath": "Difficulty breathing reported",
    "difficulty breathing": "Difficulty breathing reported",
    "can't breathe": "Difficulty breathing reported",
    "severe bleeding": "Severe bleeding reported",
    "coughing blood": "Coughing blood reported",
    "vomiting blood": "Vomiting blood reported",
    "fainting": "Loss of consciousness reported",
    "unconscious": "Loss of consciousness reported",
    "seizure": "Seizure reported",
    "stroke": "Possible stroke symptoms reported",
    "slurred speech": "Possible stroke symptoms reported",
    "suicid": "Suicidal thoughts reported",
    "self harm": "Self-harm reported",
    "severe headache": "Severe headache reported",
}


def detect_red_flags(*texts):
    """Return a list of {description, evidence, source_question} dicts."""
    found = []
    seen = set()
    for text in texts:
        if not text:
            continue
        lowered = str(text).lower()
        for keyword, description in RED_FLAG_KEYWORDS.items():
            if keyword in lowered and description not in seen:
                seen.add(description)
                found.append(
                    {
                        "description": description,
                        "evidence": keyword,
                        "source_question": "Keyword check on patient answers",
                    }
                )
    return found