"""Deterministic prescription safety checks.

This is decision support for the doctor, not a replacement for clinical
judgement. The drug lists are a small demo set and should be extended.
"""

import re

DRUG_GROUPS = {
    "penicillin": [
        "penicillin", "amoxicillin", "amoxil", "ampicillin", "augmentin",
        "co-amoxiclav", "flucloxacillin", "piperacillin",
    ],
    "sulfa": [
        "sulfa", "sulfamethoxazole", "co-trimoxazole", "cotrimoxazole",
        "septran", "bactrim",
    ],
    "nsaid": [
        "aspirin", "disprin", "ibuprofen", "brufen", "diclofenac",
        "voltaren", "naproxen", "mefenamic", "ponstan", "ketorolac",
    ],
    "cephalosporin": [
        "cephalexin", "cefixime", "cefuroxime", "ceftriaxone",
        "cefaclor", "cefdinir",
    ],
}

# allergy group -> groups that may cross-react
CROSS_REACTIVE = {"penicillin": ["cephalosporin"]}

# (drug word, group, message)
INTERACTIONS = [
    ("warfarin", "nsaid", "Warfarin with an NSAID increases bleeding risk."),
    ("methotrexate", "nsaid", "NSAIDs can raise methotrexate levels."),
]


def _norm(text: str) -> str:
    return " ".join((text or "").lower().split())


def _groups_for(name: str) -> set[str]:
    n = _norm(name)
    return {g for g, words in DRUG_GROUPS.items() if any(w in n for w in words)}


def _expand(names, brands) -> list[str]:
    """Add the ingredient of any brand named in `names`.

    "Panadol 500mg" becomes ["Panadol 500mg", "paracetamol"]. The original
    names stay first, so messages still quote what the doctor or patient typed.
    """
    out = list(names or [])
    for name in names or []:
        text = _norm(name)
        for brand in brands or []:
            brand_name = _norm(brand.get("brand_name"))
            if brand_name and re.search(r"(?<![a-z])" + re.escape(brand_name) + r"(?![a-z])", text):
                out.append(brand["ingredient"])
    return list(dict.fromkeys(out))


def check_prescription(
    prescribed: list[str],
    allergies: list[str],
    current_medications: list[str],
    brands: list[dict] | None = None,
) -> list[dict]:
    warnings: list[dict] = []
    seen: set[tuple] = set()

    def add(drug: str, severity: str, kind: str, message: str) -> None:
        key = (_norm(drug), kind, message)
        if key not in seen:
            seen.add(key)
            warnings.append(
                {"drug": drug, "severity": severity, "type": kind, "message": message}
            )

    allergies = _expand(allergies, brands)
    current_medications = _expand(current_medications, brands)

    for idx, drug in enumerate(prescribed):
        # forms[0] is what was typed; later items are ingredients of its brand.
        forms = [_norm(x) for x in _expand([drug], brands)]
        d = forms[0]
        if not d:
            continue
        drug_groups: set[str] = set()
        for f in forms:
            drug_groups |= _groups_for(f)

        # 1. Allergies
        for allergen in allergies:
            a = _norm(allergen)
            if not a:
                continue
            if any(a in f or f in a for f in forms):
                add(drug, "high", "allergy",
                    f"Patient is allergic to {allergen}.")
                continue
            allergen_groups = _groups_for(allergen)
            shared = drug_groups & allergen_groups
            if shared:
                add(drug, "high", "allergy",
                    f"{drug} is in the same drug class as the listed allergy "
                    f"({allergen}).")
                continue
            for g in allergen_groups:
                for cross in CROSS_REACTIVE.get(g, []):
                    if cross in drug_groups:
                        add(drug, "moderate", "cross_reactivity",
                            f"Possible cross-reactivity: patient is allergic "
                            f"to {allergen}.")

        # 2. Duplicate with a current medicine (one warning per drug)
        for med in current_medications:
            m = _norm(med)
            if m and any(m in f or f in m for f in forms):
                add(drug, "low", "duplicate",
                    f"Patient already takes {med}.")
                break

        # 3. Known interactions
        others = _expand(
            [x for j, x in enumerate(prescribed) if j != idx], brands
        ) + list(current_medications)
        for word, group, message in INTERACTIONS:
            if group in drug_groups and any(word in _norm(o) for o in others):
                add(drug, "high", "interaction", message)
            if any(word in f for f in forms) and any(
                group in _groups_for(o) for o in others
            ):
                add(drug, "high", "interaction", message)

    return warnings