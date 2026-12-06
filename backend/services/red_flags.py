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

# Extra phrases: spelling variants, Roman Urdu and Urdu script.
# They reuse the descriptions above, so a doctor sees one flag per concern
# even when a patient mixes languages.
RED_FLAG_KEYWORDS.update(
    {
        # Chest pain
        "chest tightness": "Chest pain reported",
        "tightness in chest": "Chest pain reported",
        "pressure in chest": "Chest pain reported",
        "pain in my chest": "Chest pain reported",
        "seene mein dard": "Chest pain reported",
        "seene me dard": "Chest pain reported",
        "seney mein dard": "Chest pain reported",
        "sine mein dard": "Chest pain reported",
        "سینے میں درد": "Chest pain reported",
        "سینے میں جکڑن": "Chest pain reported",
        # Difficulty breathing
        "trouble breathing": "Difficulty breathing reported",
        "short of breath": "Difficulty breathing reported",
        "cannot breathe": "Difficulty breathing reported",
        "cant breathe": "Difficulty breathing reported",
        "hard to breathe": "Difficulty breathing reported",
        "saans lene mein dikkat": "Difficulty breathing reported",
        "saans lene me dikkat": "Difficulty breathing reported",
        "saans lene mein takleef": "Difficulty breathing reported",
        "saans nahi aa": "Difficulty breathing reported",
        "saans phool": "Difficulty breathing reported",
        "saans ki takleef": "Difficulty breathing reported",
        "سانس لینے میں دشواری": "Difficulty breathing reported",
        "سانس لینے میں تکلیف": "Difficulty breathing reported",
        "سانس نہیں آ": "Difficulty breathing reported",
        "سانس پھول": "Difficulty breathing reported",
        # Bleeding
        "heavy bleeding": "Severe bleeding reported",
        "bohat khoon": "Severe bleeding reported",
        "bahut khoon": "Severe bleeding reported",
        "بہت خون": "Severe bleeding reported",
        "coughing up blood": "Coughing blood reported",
        "vomiting of blood": "Vomiting blood reported",
        "blood in vomit": "Vomiting blood reported",
        "khoon ki ulti": "Vomiting blood reported",
        "خون کی الٹی": "Vomiting blood reported",
        # Loss of consciousness
        "fainted": "Loss of consciousness reported",
        "passed out": "Loss of consciousness reported",
        "loss of consciousness": "Loss of consciousness reported",
        "behosh": "Loss of consciousness reported",
        "بے ہوش": "Loss of consciousness reported",
        "بیہوش": "Loss of consciousness reported",
        # Seizure
        "convulsion": "Seizure reported",
        "mirgi": "Seizure reported",
        "daura pad": "Seizure reported",
        "مرگی": "Seizure reported",
        "دورہ پڑ": "Seizure reported",
        # Possible stroke
        "face drooping": "Possible stroke symptoms reported",
        "sudden weakness": "Possible stroke symptoms reported",
        "sudden numbness": "Possible stroke symptoms reported",
        # Suicidal thoughts and self-harm
        "kill myself": "Suicidal thoughts reported",
        "want to die": "Suicidal thoughts reported",
        "end my life": "Suicidal thoughts reported",
        "khudkushi": "Suicidal thoughts reported",
        "khud kushi": "Suicidal thoughts reported",
        "marna chahta": "Suicidal thoughts reported",
        "marna chahti": "Suicidal thoughts reported",
        "خودکشی": "Suicidal thoughts reported",
        "hurt myself": "Self-harm reported",
        # New concerns
        "swelling of face": "Possible severe allergic reaction",
        "swollen tongue": "Possible severe allergic reaction",
        "throat swelling": "Possible severe allergic reaction",
        "throat closing": "Possible severe allergic reaction",
        "anaphylaxis": "Possible severe allergic reaction",
        "overdose": "Possible poisoning or overdose",
        "poisoning": "Possible poisoning or overdose",
    }
)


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
