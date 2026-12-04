import json
import logging
import os
import time
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types

# NEW: keyword safety net used by the fallback summary
from services.red_flags import detect_red_flags


# ==================================================
# CONFIGURATION
# ==================================================

load_dotenv()

logger = logging.getLogger(__name__)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()

GEMINI_MODEL = os.getenv(
    "GEMINI_MODEL",
    "gemini-3.8-flash",
).strip()

MAX_ATTEMPTS = 3

RETRYABLE_STATUS_CODES = {
    408,
    429,
    500,
    502,
    503,
    504,
}

# Allow more time for Gemini to complete generation.
REQUEST_TIMEOUT_MS = 120000

# Structured Gemini retry: 3, 6, 12 seconds.
RETRY_BASE_SECONDS = 3

# Legacy SOAP retry: 2, 4, 8 seconds.
LEGACY_RETRY_BASE_SECONDS = 2

SOURCE_QUESTIONS = {
    "chief_complaint",
    "symptom_duration",
    "previous_experience",
    "symptoms",
    "medical_history",
    "medications",
    "allergies",
}

SEVERITY_LEVELS = {
    "mild",
    "moderate",
    "severe",
    "unknown",
}


# ==================================================
# STRUCTURED RESPONSE SCHEMA
# ==================================================

STRUCTURED_RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "overall_severity": {
            "type": "STRING",
            "enum": [
                "mild",
                "moderate",
                "severe",
                "unknown",
            ],
        },
        "red_flags": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "description": {"type": "STRING"},
                    "evidence": {"type": "STRING"},
                    "source_question": {
                        "type": "STRING",
                        "enum": sorted(SOURCE_QUESTIONS),
                    },
                },
                "required": [
                    "description",
                    "evidence",
                    "source_question",
                ],
            },
        },
        "findings": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "point": {"type": "STRING"},
                    "severity": {
                        "type": "STRING",
                        "enum": [
                            "mild",
                            "moderate",
                            "severe",
                            "unknown",
                        ],
                    },
                    "red_flag": {"type": "BOOLEAN"},
                    "evidence": {"type": "STRING"},
                    "source_question": {
                        "type": "STRING",
                        "enum": sorted(SOURCE_QUESTIONS),
                    },
                },
                "required": [
                    "point",
                    "severity",
                    "red_flag",
                    "evidence",
                    "source_question",
                ],
            },
        },
        "soap": {
            "type": "OBJECT",
            "properties": {
                "subjective": {"type": "STRING"},
                "objective": {"type": "STRING"},
                "assessment": {"type": "STRING"},
                "plan": {"type": "STRING"},
            },
            "required": [
                "subjective",
                "objective",
                "assessment",
                "plan",
            ],
        },
    },
    "required": [
        "overall_severity",
        "red_flags",
        "findings",
        "soap",
    ],
}


# ==================================================
# INITIALIZE GEMINI CLIENT
# ==================================================

client = None

if GEMINI_API_KEY:
    try:
        client = genai.Client(
            api_key=GEMINI_API_KEY,
            http_options=types.HttpOptions(
                timeout=REQUEST_TIMEOUT_MS,
            ),
        )

        logger.info(
            "Gemini client initialized. Model: %s",
            GEMINI_MODEL,
        )

    except Exception as error:
        logger.exception(
            "Gemini client initialization failed. "
            "Error type: %s",
            type(error).__name__,
        )

        client = None

else:
    logger.warning(
        "GEMINI_API_KEY is missing. "
        "Fallback summaries will be used."
    )


# ==================================================
# INPUT FORMATTING
# ==================================================

def _to_text_list(values: Any) -> list[str]:
    """Convert optional intake values into readable strings."""

    if not values:
        return []

    if isinstance(values, str):
        return [values.strip()] if values.strip() else []

    if not isinstance(values, (list, tuple, set)):
        value = str(values).strip()
        return [value] if value else []

    result = []

    for item in values:
        if item is None:
            continue

        if isinstance(item, dict):
            value = (
                item.get("name")
                or item.get("description")
                or item.get("value")
                or item.get("details")
            )

            if value:
                result.append(str(value).strip())

        else:
            value = str(item).strip()

            if value:
                result.append(value)

    return result


def _format_items(values: list[str]) -> str:
    return ", ".join(values) if values else "None reported"


def _normalize_inputs(
    chief_complaint: str,
    symptom_duration: str,
    symptoms: list,
    medical_history: list,
    medications: list,
    allergies: list,
    previous_experience: str = "Not provided",
) -> dict:
    """Normalize patient-provided information."""

    return {
        "chief_complaint": (
            str(chief_complaint or "").strip()
            or "Not provided"
        ),
        "symptom_duration": (
            str(symptom_duration or "").strip()
            or "Not provided"
        ),
        "previous_experience": (
            str(previous_experience or "").strip()
            or "Not provided"
        ),
        "symptoms": _to_text_list(symptoms),
        "medical_history": _to_text_list(medical_history),
        "medications": _to_text_list(medications),
        "allergies": _to_text_list(allergies),
    }


# ==================================================
# ERROR HANDLING
# ==================================================

def _get_status_code(error: Exception):
    """Extract HTTP status code from SDK exceptions."""

    for attribute in ("code", "status_code"):
        value = getattr(error, attribute, None)

        if isinstance(value, int):
            return value

    response = getattr(error, "response", None)

    value = getattr(response, "status_code", None)

    if isinstance(value, int):
        return value

    return None


def _is_timeout_error(error: Exception) -> bool:
    name = type(error).__name__.lower()

    return (
        "timeout" in name
        or "timedout" in name
    )


def _is_connection_error(error: Exception) -> bool:
    name = type(error).__name__.lower()

    return any(
        part in name
        for part in (
            "connectionerror",
            "connecterror",
            "connectionreset",
            "networkerror",
        )
    )


def _safe_error_message(error: Exception) -> str:
    """Avoid logging the API key."""

    message = str(error)

    if GEMINI_API_KEY:
        message = message.replace(
            GEMINI_API_KEY,
            "[REDACTED]",
        )

    return message[:2000]


def _log_gemini_error(
    error: Exception,
    attempt: int,
    status_code,
):
    logger.error(
        "Gemini generation failed | "
        "Model: %s | Error type: %s | "
        "HTTP status: %s | Attempt: %s/%s | "
        "Details: %s",
        GEMINI_MODEL,
        type(error).__name__,
        status_code,
        attempt,
        MAX_ATTEMPTS,
        _safe_error_message(error),
    )


def _should_retry(error: Exception, status_code) -> bool:
    return (
        status_code in RETRYABLE_STATUS_CODES
        or _is_timeout_error(error)
        or _is_connection_error(error)
    )


def _retry_delay(
    attempt: int,
    base_seconds: int = RETRY_BASE_SECONDS,
) -> int:
    """Calculate exponential retry delay."""

    return base_seconds * (2 ** (attempt - 1))


# ==================================================
# FALLBACK SUMMARY
# ==================================================

def _fallback_summary(
    chief_complaint: str,
    symptom_duration: str,
    symptoms: list[str],
    medical_history: list[str],
    medications: list[str],
    allergies: list[str],
    previous_experience: str = "Not provided",
) -> str:

    return f"""AI SUMMARY UNAVAILABLE - FALLBACK DRAFT

This draft was assembled from information supplied by the patient.
It was not generated or verified by Gemini. A doctor must review it.

Subjective:
Chief complaint: {chief_complaint or "Not provided"}.
Reported symptom duration: {symptom_duration or "Not provided"}.
Previous experience with the same problem: {previous_experience or "Not provided"}.
Reported symptoms: {_format_items(symptoms)}.
Medical history: {_format_items(medical_history)}.
Current medications: {_format_items(medications)}.
Reported allergies: {_format_items(allergies)}.

Objective:
No objective examination findings were supplied in the patient intake information.

Assessment:
An AI-generated assessment is unavailable. Clinical assessment by a qualified
doctor is required. No diagnosis has been made by this fallback.

Plan:
A doctor should review the patient's reported information, verify relevant
medical history, medications and allergies, and complete the consultation.
"""


def _create_fallback_result(
    fallback: str,
    red_flag_texts: list[str] | None = None,
) -> dict:
    """
    Build the fallback result.

    NEW: a keyword check fills red_flags so that urgent symptoms
    (for example chest pain) are not silently missed when Gemini is
    unavailable. This is a safety net, not a diagnosis, and an empty
    result does not mean the patient is safe.

    red_flag_texts: the patient texts to scan (complaint and symptoms).
    When omitted, the whole fallback text is scanned.
    """

    texts = red_flag_texts if red_flag_texts is not None else [fallback]
    red_flags = detect_red_flags(*texts)

    structured_data = None

    if red_flags:
        structured_data = {
            "overall_severity": "unknown",
            "red_flags": red_flags,
            "findings": [],
            "soap": {
                "subjective": "",
                "objective": "",
                "assessment": "",
                "plan": "",
            },
            "source": "keyword_check",
        }

    return {
        "summary": fallback,
        "structured_data": structured_data,
        "ai_generated": False,
    }


# ==================================================
# VALIDATE STRUCTURED RESPONSE
# ==================================================

def _validate_structured_response(data: Any) -> dict:

    if not isinstance(data, dict):
        raise ValueError("Response must be a JSON object.")

    overall_severity = data.get("overall_severity")

    if overall_severity not in SEVERITY_LEVELS:
        raise ValueError("Invalid overall severity.")

    red_flags = data.get("red_flags")
    findings = data.get("findings")
    soap = data.get("soap")

    if not isinstance(red_flags, list):
        raise ValueError("Red flags must be a list.")

    if not isinstance(findings, list):
        raise ValueError("Findings must be a list.")

    if not isinstance(soap, dict):
        raise ValueError("SOAP must be an object.")

    validated_red_flags = []

    for flag in red_flags:

        if not isinstance(flag, dict):
            raise ValueError("Invalid red flag object.")

        description = flag.get("description")
        evidence = flag.get("evidence")
        source = flag.get("source_question")

        if not isinstance(description, str) or not description.strip():
            raise ValueError("Red flag description is missing.")

        if not isinstance(evidence, str) or not evidence.strip():
            raise ValueError("Red flag evidence is missing.")

        if source not in SOURCE_QUESTIONS:
            raise ValueError("Invalid red flag source question.")

        validated_red_flags.append({
            "description": description.strip(),
            "evidence": evidence.strip(),
            "source_question": source,
        })

    validated_findings = []

    for finding in findings:

        if not isinstance(finding, dict):
            raise ValueError("Invalid finding object.")

        point = finding.get("point")
        severity = finding.get("severity")
        red_flag = finding.get("red_flag")
        evidence = finding.get("evidence")
        source = finding.get("source_question")

        if not isinstance(point, str) or not point.strip():
            raise ValueError("Finding point is missing.")

        if severity not in SEVERITY_LEVELS:
            raise ValueError("Invalid finding severity.")

        if not isinstance(red_flag, bool):
            raise ValueError("Finding red_flag must be boolean.")

        if not isinstance(evidence, str):
            raise ValueError("Finding evidence must be a string.")

        if source not in SOURCE_QUESTIONS:
            raise ValueError("Invalid finding source question.")

        if red_flag and not evidence.strip():
            raise ValueError("Red flag finding requires evidence.")

        validated_findings.append({
            "point": point.strip(),
            "severity": severity,
            "red_flag": red_flag,
            "evidence": evidence.strip(),
            "source_question": source,
        })

    validated_soap = {}

    for field in (
        "subjective",
        "objective",
        "assessment",
        "plan",
    ):
        value = soap.get(field)

        if not isinstance(value, str) or not value.strip():
            raise ValueError(
                f"SOAP field '{field}' is missing or invalid."
            )

        validated_soap[field] = value.strip()

    return {
        "overall_severity": overall_severity,
        "red_flags": validated_red_flags,
        "findings": validated_findings,
        "soap": validated_soap,
    }


# ==================================================
# BUILD READABLE SOAP SUMMARY
# ==================================================

def _build_soap_text(soap: dict) -> str:

    return (
        "AI-GENERATED DRAFT - REQUIRES DOCTOR REVIEW\n\n"
        f"Subjective:\n{soap['subjective']}\n\n"
        f"Objective:\n{soap['objective']}\n\n"
        f"Assessment:\n{soap['assessment']}\n\n"
        f"Plan:\n{soap['plan']}"
    )


# ==================================================
# BUILD STRUCTURED PROMPT
# ==================================================

def _build_structured_prompt(inputs: dict) -> str:

    return f"""
You are a clinical documentation assistant.

Create a structured clinical documentation draft using ONLY
the patient intake information supplied below.

This is for qualified doctor review. It is NOT a diagnosis,
medical decision, or treatment plan.

STRICT SAFETY RULES:

1. Never diagnose the patient.
2. Never prescribe medication or recommend treatment.
3. Never invent or assume patient information.
4. Never convert patient-reported information into objective findings.
5. Never claim that an examination was performed.
6. Never claim that a doctor reviewed or approved this draft.
7. Preserve uncertainty and patient wording where relevant.
8. Use "unknown" when severity is not explicitly supported.
9. Do not interpret previous experience as a confirmed diagnosis.
10. Do not invent missing dates, measurements, symptoms,
    history, medications, or allergies.

SEVERITY RULES:

- Use mild, moderate, or severe only when explicitly supported.
- Otherwise use unknown.
- Do not guess overall severity.

RED FLAG RULES:

- Identify only potential concerns explicitly supported by the
  patient's information.
- A red flag is a potential concern for clinician review,
  not a confirmed diagnosis.
- Every red flag must include evidence and its source question.
- Do not invent red flags.
- An empty red_flags list is appropriate when none are supported.
- Do not interpret an empty list as proof that the patient is safe.

SOURCE QUESTION VALUES:

chief_complaint
symptom_duration
previous_experience
symptoms
medical_history
medications
allergies

SOAP RULES:

Subjective: Summarize patient-reported information.

Objective: State that no objective examination data was supplied
unless objective data is explicitly included.

Assessment: State that a qualified doctor must assess the information.
Do not provide a diagnosis.

Plan: State that a doctor should review the information and complete
the clinical assessment. Do not prescribe or recommend treatment.

PATIENT INTAKE INFORMATION:

Chief Complaint:
{inputs["chief_complaint"]}

Symptom Duration:
{inputs["symptom_duration"]}

Previous Experience:
{inputs["previous_experience"]}

Symptoms:
{_format_items(inputs["symptoms"])}

Medical History:
{_format_items(inputs["medical_history"])}

Current Medications:
{_format_items(inputs["medications"])}

Allergies:
{_format_items(inputs["allergies"])}

Return only JSON matching the supplied response schema.
Do not include Markdown or code fences.
"""


# ==================================================
# STRUCTURED GEMINI GENERATION
# ==================================================

def generate_clinical_summary(
    chief_complaint: str,
    symptom_duration: str,
    symptoms: list,
    medical_history: list,
    medications: list,
    allergies: list,
    previous_experience: str = "Not provided",
) -> dict:
    """
    Generate and validate a structured clinical summary.

    Returns:
        {
            "summary": str,
            "structured_data": dict | None,
            "ai_generated": bool
        }
    """

    inputs = _normalize_inputs(
        chief_complaint=chief_complaint,
        symptom_duration=symptom_duration,
        symptoms=symptoms,
        medical_history=medical_history,
        medications=medications,
        allergies=allergies,
        previous_experience=previous_experience,
    )

    fallback = _fallback_summary(
        chief_complaint=inputs["chief_complaint"],
        symptom_duration=inputs["symptom_duration"],
        symptoms=inputs["symptoms"],
        medical_history=inputs["medical_history"],
        medications=inputs["medications"],
        allergies=inputs["allergies"],
        previous_experience=inputs["previous_experience"],
    )

    # NEW: only current complaint and symptoms are scanned for red flags.
    # Medical history is not scanned, because a past condition
    # (for example an old stroke) is not a current emergency.
    red_flag_texts = [inputs["chief_complaint"], *inputs["symptoms"]]

    if client is None:
        logger.error(
            "Gemini client is unavailable. Using fallback."
        )
        return _create_fallback_result(fallback, red_flag_texts)

    prompt = _build_structured_prompt(inputs)

    for attempt in range(1, MAX_ATTEMPTS + 1):

        try:
            logger.info(
                "Structured Gemini request %s/%s using %s",
                attempt,
                MAX_ATTEMPTS,
                GEMINI_MODEL,
            )

            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=STRUCTURED_RESPONSE_SCHEMA,
                    temperature=0.2,
                    max_output_tokens=2048,
                ),
            )

            generated_text = getattr(response, "text", None)

            if (
                not isinstance(generated_text, str)
                or not generated_text.strip()
            ):
                raise ValueError(
                    "Gemini returned an empty response."
                )

            parsed_data = json.loads(generated_text.strip())

            structured_data = _validate_structured_response(
                parsed_data
            )

            summary_text = _build_soap_text(
                structured_data["soap"]
            )

            logger.info(
                "Structured clinical summary generated and validated."
            )

            return {
                "summary": summary_text,
                "structured_data": structured_data,
                "ai_generated": True,
            }

        except Exception as error:

            status_code = _get_status_code(error)

            retryable = _should_retry(
                error,
                status_code,
            )

            _log_gemini_error(
                error,
                attempt,
                status_code,
            )

            if retryable and attempt < MAX_ATTEMPTS:

                # Structured retry: 3, 6, 12 seconds.
                delay = _retry_delay(attempt)

                logger.warning(
                    "Temporary Gemini failure. "
                    "Retrying in %s seconds.",
                    delay,
                )

                time.sleep(delay)
                continue

            if not retryable:
                logger.error(
                    "Non-retryable Gemini error. "
                    "Using fallback summary."
                )

            break

    logger.warning(
        "Gemini structured generation unsuccessful. "
        "Saving fallback with keyword red-flag check only."
    )

    return _create_fallback_result(fallback, red_flag_texts)


# ==================================================
# LEGACY SOAP GENERATION
# PRESERVED FOR BACKWARD COMPATIBILITY
# ==================================================

def generate_soap_summary(
    chief_complaint: str,
    symptom_duration: str,
    symptoms: list,
    medical_history: list,
    medications: list,
    allergies: list,
    previous_experience: str = "Not provided",
) -> str:
    """
    Legacy SOAP generation function.

    Preserved for existing callers and tests.
    """

    inputs = _normalize_inputs(
        chief_complaint=chief_complaint,
        symptom_duration=symptom_duration,
        symptoms=symptoms,
        medical_history=medical_history,
        medications=medications,
        allergies=allergies,
        previous_experience=previous_experience,
    )

    fallback = _fallback_summary(
        chief_complaint=inputs["chief_complaint"],
        symptom_duration=inputs["symptom_duration"],
        symptoms=inputs["symptoms"],
        medical_history=inputs["medical_history"],
        medications=inputs["medications"],
        allergies=inputs["allergies"],
        previous_experience=inputs["previous_experience"],
    )

    if client is None:
        logger.warning(
            "Gemini client unavailable for legacy SOAP generation."
        )
        return fallback

    prompt = f"""
You are a clinical documentation assistant.

Create a concise draft SOAP summary using ONLY the
information supplied below.

STRICT RULES:

- Do not diagnose the patient.
- Do not recommend treatment or prescribe medication.
- Do not invent, infer, or assume information.
- Do not present patient-reported information as examination findings.
- Clearly state when objective findings were not provided.
- Assessment must state that a qualified doctor must perform
  the clinical assessment.
- Plan must state that the doctor should review the information.
- Preserve uncertainty and patient-reported details.
- Do not claim that a doctor reviewed or approved the summary.

PATIENT INTAKE INFORMATION:

Chief Complaint:
{inputs["chief_complaint"]}

Symptom Duration:
{inputs["symptom_duration"]}

Previous Experience:
{inputs["previous_experience"]}

Symptoms:
{_format_items(inputs["symptoms"])}

Medical History:
{_format_items(inputs["medical_history"])}

Current Medications:
{_format_items(inputs["medications"])}

Allergies:
{_format_items(inputs["allergies"])}

Use exactly these sections:

Subjective:
Objective:
Assessment:
Plan:

This is a draft for clinician review,
not a diagnosis or treatment plan.
"""

    for attempt in range(1, MAX_ATTEMPTS + 1):

        try:
            logger.info(
                "Legacy Gemini request %s/%s using %s",
                attempt,
                MAX_ATTEMPTS,
                GEMINI_MODEL,
            )

            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.2,
                    max_output_tokens=2048,
                ),
            )

            generated_text = getattr(response, "text", None)

            if (
                not isinstance(generated_text, str)
                or not generated_text.strip()
            ):
                raise ValueError(
                    "Gemini returned an empty response."
                )

            logger.info(
                "Legacy SOAP summary generated successfully."
            )

            return (
                "AI-GENERATED DRAFT - REQUIRES DOCTOR REVIEW\n\n"
                + generated_text.strip()
            )

        except Exception as error:

            status_code = _get_status_code(error)

            _log_gemini_error(
                error,
                attempt,
                status_code,
            )

            if (
                _should_retry(error, status_code)
                and attempt < MAX_ATTEMPTS
            ):
                # Legacy retry: 2, 4, 8 seconds.
                delay = _retry_delay(
                    attempt,
                    base_seconds=LEGACY_RETRY_BASE_SECONDS,
                )

                logger.warning(
                    "Temporary legacy Gemini failure. "
                    "Retrying in %s seconds.",
                    delay,
                )

                time.sleep(delay)
                continue

            break

    logger.warning(
        "Legacy Gemini generation failed. Using fallback."
    )

    return fallback