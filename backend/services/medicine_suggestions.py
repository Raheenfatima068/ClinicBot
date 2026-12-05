"""Commonly used medicine options for the doctor's consideration.

Decision support only. Rows are shown only when a named clinician has
reviewed them (reviewed_by is set). Every option is also run through the
existing safety check, and conflicts are flagged, never hidden.
"""

import re

from services.safety_check import check_prescription

DISCLAIMER = (
    "Commonly used options for the doctor's consideration. These are not "
    "prescriptions or recommendations for this patient. The doctor decides."
)


def _norm(text) -> str:
    return " ".join((text or "").lower().split())


def _keywords(raw) -> list[str]:
    return [k.strip().lower() for k in (raw or "").split(",") if k.strip()]


def _matches(keyword: str, text: str) -> bool:
    # Whole-word match, so "ear pain" does not match "clear painful".
    return re.search(r"\b" + re.escape(keyword) + r"\b", text) is not None


def _to_age(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def build_suggestions(
    complaint_text: str,
    age,
    conditions: list[dict],
    brands: list[dict],
    allergies: list[str],
    current_medications: list[str],
) -> list[dict]:
    text = _norm(complaint_text)
    age_value = _to_age(age)

    brands_by_ingredient: dict[str, list[dict]] = {}
    for brand in brands:
        brands_by_ingredient.setdefault(_norm(brand["ingredient"]), []).append(brand)

    def expand(names: list[str]) -> list[str]:
        # A brand the patient names also counts as its ingredient,
        # so "panadol" is treated as "paracetamol" too.
        out = list(names)
        for n in names:
            for brand in brands:
                if _matches(_norm(brand["brand_name"]), _norm(n)):
                    out.append(brand["ingredient"])
        return list(dict.fromkeys(out))

    allergies = expand(allergies)
    current_medications = expand(current_medications)

    grouped: dict[str, dict] = {}

    for row in conditions:
        # Unreviewed rows never appear.
        if not (row.get("reviewed_by") or "").strip():
            continue
        if not any(_matches(k, text) for k in _keywords(row.get("keywords"))):
            continue

        label = row["condition_label"]
        entry = grouped.setdefault(
            label, {"condition": label, "options": [], "_seen": set()}
        )

        ingredient = row["ingredient"]
        candidates = brands_by_ingredient.get(_norm(ingredient)) or [None]

        for brand in candidates:
            brand_name = brand["brand_name"] if brand else None
            key = (_norm(ingredient), _norm(brand_name))
            if key in entry["_seen"]:
                continue
            entry["_seen"].add(key)

            name = f"{brand_name} ({ingredient})" if brand_name else ingredient
            warnings = check_prescription([name], allergies, current_medications)

            if age_value is not None and age_value < 16 and "aspirin" in name.lower():
                warnings.append(
                    {
                        "drug": name,
                        "severity": "high",
                        "type": "age",
                        "message": "Aspirin is generally avoided in children and teenagers.",
                    }
                )

            entry["options"].append(
                {
                    "ingredient": ingredient,
                    "brand_name": brand_name,
                    "form": brand.get("form") if brand else None,
                    "note": row.get("note"),
                    "reviewed_by": row["reviewed_by"],
                    "warnings": warnings,
                    "flagged": bool(warnings),
                }
            )

    results = []
    for entry in grouped.values():
        entry.pop("_seen")
        # Unflagged options first, flagged ones last but still visible.
        entry["options"].sort(key=lambda o: o["flagged"])
        results.append(entry)

    return results