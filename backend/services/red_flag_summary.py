"""Combine keyword red flags with red flags stored in the AI summary.

Used by the doctor dashboard so that a session with any red flag can be
marked in the list. This is a screening aid, not a diagnosis.
"""

from services.red_flags import detect_red_flags


def summarise_red_flags(chief_complaint, symptom_names, structured_data):
    """Return {"has_red_flag": bool, "flags": [descriptions]} for a session."""
    flags = [
        item["description"]
        for item in detect_red_flags(chief_complaint, *(symptom_names or []))
    ]

    if isinstance(structured_data, dict):
        stored = structured_data.get("red_flags")
        if isinstance(stored, list):
            for item in stored:
                if isinstance(item, dict) and item.get("description"):
                    flags.append(str(item["description"]))

    unique = []
    for description in flags:
        if description not in unique:
            unique.append(description)

    return {"has_red_flag": bool(unique), "flags": unique}
