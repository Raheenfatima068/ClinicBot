import logging
from datetime import datetime
from io import BytesIO
from xml.sax.saxutils import escape  # nosec B406

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response

from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from database import get_db
from services.red_flag_summary import summarise_red_flags
from services.audit_log import log_event
from models import (
    User,
    PatientProfile,
    IntakeSession,
    Symptom,
    MedicalHistory,
    Medication,
    Allergy,
    ClinicalSummary,
    SummaryStatusLog,  # NEW: audit log of review status changes
)
from dependencies import get_current_user
from schemas import (
    ClinicalSummaryReview,
    BulkClinicalSummaryReview,
)
from services.intake_logic import can_change_status

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/doctor",
    tags=["Doctor Dashboard"],
)


# --------------------------------------------------
# FALLBACK DETECTION
# FIXED: the fallback text uses a hyphen, but this file only
# looked for an em dash, so fallbacks were never recognized.
# --------------------------------------------------

FALLBACK_MARKERS = (
    "AI SUMMARY UNAVAILABLE - FALLBACK DRAFT",
    "AI SUMMARY UNAVAILABLE — FALLBACK DRAFT",
)


def is_fallback_summary(summary_text, structured_data) -> bool:
    """True when a summary was NOT produced by the AI."""

    text = summary_text or ""

    if any(marker in text for marker in FALLBACK_MARKERS):
        return True

    # A fallback that only carries keyword-based red flags.
    if (
        isinstance(structured_data, dict)
        and structured_data.get("source") == "keyword_check"
    ):
        return True

    return False


# --------------------------------------------------
# DOCTOR AUTHORIZATION
# --------------------------------------------------

def require_doctor(current_user: User):
    if current_user.role != "doctor":
        raise HTTPException(
            status_code=403,
            detail="Doctor access required.",
        )

    if current_user.tenant_id is None:
        raise HTTPException(
            status_code=403,
            detail="Doctor is not assigned to a clinic.",
        )

    return current_user


# --------------------------------------------------
# CLINICAL SUMMARY SERIALIZATION
# --------------------------------------------------


def serialize_clinical_summary(
    clinical_summary: ClinicalSummary,
):
    """
    Serialize a clinical summary for the doctor dashboard.
    Includes readable SOAP text and structured clinical data.
    """

    summary_text = clinical_summary.summary or ""

    structured_data = clinical_summary.structured_data

    generation_status = getattr(
        clinical_summary,
        "generation_status",
        "completed",
    )

    # FIXED: uses the shared helper (hyphen, em dash, keyword source).
    fallback_used = is_fallback_summary(
        summary_text,
        structured_data,
    )

    ai_generated = (
        generation_status == "completed"
        and structured_data is not None
        and not fallback_used
    )

    return {
        "summary_id": clinical_summary.id,
        "summary": summary_text,
        "structured_data": (
            structured_data
            if generation_status == "completed"
            else None
        ),
        "ai_generated": ai_generated,
        "fallback_used": fallback_used,
        "generation_status": generation_status,
        "review_status": clinical_summary.review_status,
        "doctor_notes": clinical_summary.doctor_notes,
        "created_at": clinical_summary.created_at,
        "updated_at": clinical_summary.updated_at,
    }


# --------------------------------------------------
# DOCTOR DASHBOARD
# GET /doctor/dashboard
# --------------------------------------------------

@router.get("/dashboard")
def doctor_dashboard(
    review_status: str | None = None,
    search: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    require_doctor(current_user)

    allowed_statuses = {
        "pending",
        "reviewed",
        "approved",
    }

    if review_status is not None:
        review_status = review_status.strip().lower()

        if review_status not in allowed_statuses:
            raise HTTPException(
                status_code=422,
                detail=(
                    "Invalid review status. "
                    "Allowed values: pending, reviewed, approved."
                ),
            )

    search_text = (search or "").strip().lower()

    try:
        sessions = (
            db.query(IntakeSession)
            .join(
                PatientProfile,
                IntakeSession.patient_id == PatientProfile.id,
            )
            .join(
                User,
                PatientProfile.user_id == User.id,
            )
            .filter(
                IntakeSession.assigned_doctor_id == current_user.id,
                User.tenant_id == current_user.tenant_id,
            )
            .all()
        )

        dashboard_data = []

        pending_reviews = 0
        reviewed_summaries = 0
        approved_summaries = 0

        for session in sessions:
            patient = session.patient

            if patient is None or patient.user is None:
                continue

            user = patient.user

            patient_name = (
                user.full_name or ""
            ).strip().lower()

            patient_email = (
                user.email or ""
            ).strip().lower()

            complaint = (
                session.chief_complaint or ""
            ).strip().lower()

            if search_text and not any(
                search_text in field
                for field in (
                    patient_name,
                    patient_email,
                    complaint,
                )
            ):
                continue

            clinical_summary = (
                db.query(ClinicalSummary)
                .filter(
                    ClinicalSummary.intake_session_id == session.id
                )
                .first()
            )

            # NEW: hide empty intakes (no complaint and no summary).
            # Sessions with a complaint but no summary yet stay visible.
            if not complaint and clinical_summary is None:
                continue

            if clinical_summary:
                if clinical_summary.review_status == "pending":
                    pending_reviews += 1

                elif clinical_summary.review_status == "reviewed":
                    reviewed_summaries += 1

                elif clinical_summary.review_status == "approved":
                    approved_summaries += 1

            if review_status is not None:
                if (
                    clinical_summary is None
                    or clinical_summary.review_status != review_status
                ):
                    continue

            symptoms = (
                db.query(Symptom)
                .filter(
                    Symptom.intake_session_id == session.id
                )
                .all()
            )

            medical_history = (
                db.query(MedicalHistory)
                .filter(
                    MedicalHistory.intake_session_id == session.id
                )
                .all()
            )

            medications = (
                db.query(Medication)
                .filter(
                    Medication.intake_session_id == session.id
                )
                .all()
            )

            allergies = (
                db.query(Allergy)
                .filter(
                    Allergy.intake_session_id == session.id
                )
                .all()
            )

            # Structured clinical summary response.
            summary_data = (
                serialize_clinical_summary(clinical_summary)
                if clinical_summary
                else None
            )

            red_flag_info = summarise_red_flags(
                session.chief_complaint,
                [item.symptom_name for item in symptoms],
                clinical_summary.structured_data if clinical_summary else None,
            )

            dashboard_data.append(
                {
                    "red_flag_info": red_flag_info,
                    "patient": {
                        "patient_id": patient.id,
                        "user_id": user.id,
                        "full_name": user.full_name,
                        "email": user.email,
                        "age": patient.age,
                        "gender": patient.gender,
                        "phone": patient.phone,
                        "preferred_language": (
                            patient.preferred_language
                        ),
                    },

                    "intake_session": {
                        "session_id": session.id,
                        "status": session.status,
                        "chief_complaint": session.chief_complaint,
                        "symptom_duration": session.symptom_duration,
                        "created_at": session.created_at,
                    },

                    "symptoms": [
                        {
                            "id": item.id,
                            "name": item.symptom_name,
                            "severity": item.severity,
                            "duration": item.duration,
                        }
                        for item in symptoms
                    ],

                    "medical_history": [
                        {
                            "id": item.id,
                            "condition": item.condition_name,
                            "details": item.details,
                        }
                        for item in medical_history
                    ],

                    "medications": [
                        {
                            "id": item.id,
                            "name": item.medication_name,
                            "dosage": item.dosage,
                            "frequency": item.frequency,
                        }
                        for item in medications
                    ],

                    "allergies": [
                        {
                            "id": item.id,
                            "allergen": item.allergen,
                            "reaction": item.reaction,
                        }
                        for item in allergies
                    ],

                    "clinical_summary": summary_data,
                }
            )

        log_event("dashboard.view", user=current_user, request=request)
        return {
            "message": (
                "Doctor dashboard data retrieved successfully"
            ),

            "doctor": {
                "id": current_user.id,
                "name": current_user.full_name,
                "role": current_user.role,
            },

            "statistics": {
                "total_sessions": len(dashboard_data),
                "pending_reviews": pending_reviews,
                "reviewed_summaries": reviewed_summaries,
                "approved_summaries": approved_summaries,
            },

            "total_sessions": len(dashboard_data),

            "filter": {
                "review_status": review_status,
                "search": search,
            },

            "sessions": dashboard_data,
        }

    except SQLAlchemyError as exc:
        logger.exception(
            "Database error while loading doctor dashboard."
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to load the doctor dashboard.",
        ) from exc


# --------------------------------------------------
# GET DOCTOR SESSION DETAILS
# GET /doctor/sessions/{session_id}
# --------------------------------------------------

@router.get("/sessions/{session_id}")
def get_doctor_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    require_doctor(current_user)

    try:
        session = (
            db.query(IntakeSession)
            .join(
                PatientProfile,
                IntakeSession.patient_id == PatientProfile.id,
            )
            .join(
                User,
                PatientProfile.user_id == User.id,
            )
            .filter(
                IntakeSession.id == session_id,
                IntakeSession.assigned_doctor_id == current_user.id,
                User.tenant_id == current_user.tenant_id,
            )
            .first()
        )

        if session is None:
            raise HTTPException(
                status_code=404,
                detail="Intake session not found.",
            )

        patient = session.patient

        if patient is None:
            raise HTTPException(
                status_code=404,
                detail="Patient profile not found.",
            )

        user = patient.user

        if user is None:
            raise HTTPException(
                status_code=404,
                detail="Patient user not found.",
            )

        symptoms = (
            db.query(Symptom)
            .filter(
                Symptom.intake_session_id == session_id
            )
            .all()
        )

        medical_history = (
            db.query(MedicalHistory)
            .filter(
                MedicalHistory.intake_session_id == session_id
            )
            .all()
        )

        medications = (
            db.query(Medication)
            .filter(
                Medication.intake_session_id == session_id
            )
            .all()
        )

        allergies = (
            db.query(Allergy)
            .filter(
                Allergy.intake_session_id == session_id
            )
            .all()
        )

        clinical_summary = (
            db.query(ClinicalSummary)
            .filter(
                ClinicalSummary.intake_session_id == session_id
            )
            .first()
        )

        # Structured clinical summary response.
        summary_data = (
            serialize_clinical_summary(clinical_summary)
            if clinical_summary
            else None
        )

        log_event("session.view", user=current_user, request=request, target_type="session", target_id=session_id)
        return {
            "message": (
                "Doctor session details retrieved successfully"
            ),

            "patient": {
                "patient_id": patient.id,
                "user_id": user.id,
                "full_name": user.full_name,
                "email": user.email,
                "age": patient.age,
                "gender": patient.gender,
                "phone": patient.phone,
                "preferred_language": (
                    patient.preferred_language
                ),
            },

            "intake_session": {
                "session_id": session.id,
                "status": session.status,
                "chief_complaint": session.chief_complaint,
                "symptom_duration": session.symptom_duration,
                "created_at": session.created_at,
            },

            "symptoms": [
                {
                    "id": item.id,
                    "name": item.symptom_name,
                    "severity": item.severity,
                    "duration": item.duration,
                }
                for item in symptoms
            ],

            "medical_history": [
                {
                    "id": item.id,
                    "condition": item.condition_name,
                    "details": item.details,
                }
                for item in medical_history
            ],

            "medications": [
                {
                    "id": item.id,
                    "name": item.medication_name,
                    "dosage": item.dosage,
                    "frequency": item.frequency,
                }
                for item in medications
            ],

            "allergies": [
                {
                    "id": item.id,
                    "allergen": item.allergen,
                    "reaction": item.reaction,
                }
                for item in allergies
            ],

            "clinical_summary": summary_data,
        }

    except HTTPException:
        raise

    except SQLAlchemyError as exc:
        logger.exception(
            "Database error retrieving doctor session."
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve the doctor session.",
        ) from exc


# --------------------------------------------------
# REVIEW CLINICAL SUMMARY
# PUT /doctor/sessions/{session_id}/review
# --------------------------------------------------

@router.put("/sessions/{session_id}/review")
def review_doctor_session(
    session_id: int,
    review_data: ClinicalSummaryReview,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    require_doctor(current_user)

    try:
        session = (
            db.query(IntakeSession)
            .join(
                PatientProfile,
                IntakeSession.patient_id == PatientProfile.id,
            )
            .join(
                User,
                PatientProfile.user_id == User.id,
            )
            .filter(
                IntakeSession.id == session_id,
                IntakeSession.assigned_doctor_id == current_user.id,
                User.tenant_id == current_user.tenant_id,
            )
            .first()
        )

        if session is None:
            raise HTTPException(
                status_code=404,
                detail="Intake session not found.",
            )

        clinical_summary = (
            db.query(ClinicalSummary)
            .filter(
                ClinicalSummary.intake_session_id == session_id
            )
            .first()
        )

        if clinical_summary is None:
            raise HTTPException(
                status_code=404,
                detail="Clinical summary not found.",
            )

        current_status = clinical_summary.review_status
        new_status = review_data.review_status

        if current_status != new_status and not can_change_status(
            current_status,
            new_status,
        ):
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Cannot change review status from "
                    f"'{current_status}' to '{new_status}'."
                ),
            )

        if new_status in {"reviewed", "approved"} and not (
            review_data.doctor_notes or ""
        ).strip():
            raise HTTPException(
                status_code=422,
                detail=(
                    "Doctor notes are required before marking "
                    "a summary as reviewed or approved."
                ),
            )

        # NEW: audit log. Saved in the same transaction as the status
        # change, and only when the status really changes.
        if current_status != new_status:
            db.add(
                SummaryStatusLog(
                    summary_id=clinical_summary.id,
                    old_status=current_status,
                    new_status=new_status,
                    changed_by_user_id=current_user.id,
                )
            )

        clinical_summary.review_status = new_status
        clinical_summary.doctor_notes = review_data.doctor_notes

        db.commit()
        db.refresh(clinical_summary)

        log_event("summary.review", user=current_user, request=request, target_type="session", target_id=session_id)
        return {
            "message": (
                "Clinical summary reviewed successfully"
            ),
            "session_id": session_id,
            "summary_id": clinical_summary.id,
            "review_status": clinical_summary.review_status,
            "doctor_notes": clinical_summary.doctor_notes,
            "summary": clinical_summary.summary,
            "structured_data": clinical_summary.structured_data,
            # FIXED: a keyword-only fallback is not AI-generated.
            "ai_generated": (
                clinical_summary.structured_data is not None
                and not is_fallback_summary(
                    clinical_summary.summary,
                    clinical_summary.structured_data,
                )
            ),
            "created_at": clinical_summary.created_at,
            "updated_at": clinical_summary.updated_at,
        }

    except HTTPException:
        db.rollback()
        raise

    except SQLAlchemyError as exc:
        db.rollback()

        logger.exception(
            "Database error saving clinical summary review."
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to save the clinical summary review.",
        ) from exc


# --------------------------------------------------
# BULK REVIEW CLINICAL SUMMARIES
# PUT /doctor/summaries/bulk-review
# --------------------------------------------------

@router.put("/summaries/bulk-review")
def bulk_review_summaries(
    review_data: BulkClinicalSummaryReview,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    require_doctor(current_user)

    session_ids = review_data.session_ids
    new_status = review_data.review_status
    doctor_notes = review_data.doctor_notes

    if new_status in {"reviewed", "approved"} and not (
        doctor_notes or ""
    ).strip():
        raise HTTPException(
            status_code=422,
            detail=(
                "Doctor notes are required for reviewed "
                "or approved summaries."
            ),
        )

    try:
        sessions = (
            db.query(IntakeSession)
            .join(
                PatientProfile,
                IntakeSession.patient_id == PatientProfile.id,
            )
            .join(
                User,
                PatientProfile.user_id == User.id,
            )
            .filter(
                IntakeSession.id.in_(session_ids),
                IntakeSession.assigned_doctor_id == current_user.id,
                User.tenant_id == current_user.tenant_id,
            )
            .all()
        )

        if len(sessions) != len(session_ids):
            raise HTTPException(
                status_code=404,
                detail=(
                    "One or more sessions were not found "
                    "or are not assigned to this doctor."
                ),
            )

        summaries = (
            db.query(ClinicalSummary)
            .filter(
                ClinicalSummary.intake_session_id.in_(session_ids)
            )
            .all()
        )

        summaries_by_session = {
            summary.intake_session_id: summary
            for summary in summaries
        }

        if len(summaries_by_session) != len(session_ids):
            raise HTTPException(
                status_code=404,
                detail=(
                    "One or more clinical summaries were not found."
                ),
            )

        for session_id in session_ids:
            summary = summaries_by_session[session_id]

            if summary.generation_status != "completed":
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "Summary generation is not completed "
                        f"for session {session_id}."
                    ),
                )

            current_status = summary.review_status

            if (
                current_status != new_status
                and not can_change_status(
                    current_status,
                    new_status,
                )
            ):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        f"Cannot change session {session_id} "
                        f"from '{current_status}' to '{new_status}'."
                    ),
                )

        updated_sessions = []

        for session_id in session_ids:
            summary = summaries_by_session[session_id]

            # NEW: audit log for every summary whose status changes.
            old_status = summary.review_status

            if old_status != new_status:
                db.add(
                    SummaryStatusLog(
                        summary_id=summary.id,
                        old_status=old_status,
                        new_status=new_status,
                        changed_by_user_id=current_user.id,
                    )
                )

            summary.review_status = new_status
            summary.doctor_notes = doctor_notes

            updated_sessions.append(
                {
                    "session_id": session_id,
                    "summary_id": summary.id,
                    "review_status": summary.review_status,
                }
            )

        db.commit()

        log_event("summary.bulk_review", user=current_user, request=request)
        return {
            "message": (
                "Clinical summaries updated successfully."
            ),
            "updated_count": len(updated_sessions),
            "review_status": new_status,
            "sessions": updated_sessions,
        }

    except HTTPException:
        db.rollback()
        raise

    except SQLAlchemyError as exc:
        db.rollback()

        logger.exception(
            "Database error during bulk summary review."
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "Unable to complete bulk clinical summary review."
            ),
        ) from exc


# --------------------------------------------------
# EXPORT APPROVED CLINICAL SUMMARY AS PDF
# GET /doctor/sessions/{session_id}/pdf
# --------------------------------------------------

@router.get("/sessions/{session_id}/pdf")
def export_clinical_summary_pdf(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    request: Request = None,
):
    require_doctor(current_user)

    try:
        # Verify session ownership and clinic access.
        session = (
            db.query(IntakeSession)
            .join(
                PatientProfile,
                IntakeSession.patient_id == PatientProfile.id,
            )
            .join(
                User,
                PatientProfile.user_id == User.id,
            )
            .filter(
                IntakeSession.id == session_id,
                IntakeSession.assigned_doctor_id == current_user.id,
                User.tenant_id == current_user.tenant_id,
            )
            .first()
        )

        if session is None:
            raise HTTPException(
                status_code=404,
                detail="Intake session not found.",
            )

        patient = session.patient

        if patient is None:
            raise HTTPException(
                status_code=404,
                detail="Patient profile not found.",
            )

        patient_user = patient.user

        if patient_user is None:
            raise HTTPException(
                status_code=404,
                detail="Patient user not found.",
            )

        # Retrieve clinical summary.
        clinical_summary = (
            db.query(ClinicalSummary)
            .filter(
                ClinicalSummary.intake_session_id == session_id
            )
            .first()
        )

        if clinical_summary is None:
            raise HTTPException(
                status_code=404,
                detail="Clinical summary not found.",
            )

        if clinical_summary.generation_status != "completed":
            raise HTTPException(
                status_code=409,
                detail=(
                    "Clinical summary generation is not completed."
                ),
            )

        if clinical_summary.review_status != "approved":
            raise HTTPException(
                status_code=409,
                detail=(
                    "Only approved clinical summaries can be exported."
                ),
            )

        # Retrieve patient intake records.
        symptoms = (
            db.query(Symptom)
            .filter(
                Symptom.intake_session_id == session_id
            )
            .all()
        )

        medical_history = (
            db.query(MedicalHistory)
            .filter(
                MedicalHistory.intake_session_id == session_id
            )
            .all()
        )

        medications = (
            db.query(Medication)
            .filter(
                Medication.intake_session_id == session_id
            )
            .all()
        )

        allergies = (
            db.query(Allergy)
            .filter(
                Allergy.intake_session_id == session_id
            )
            .all()
        )

        # Create PDF in memory.
        pdf_buffer = BytesIO()

        document = SimpleDocTemplate(
            pdf_buffer,
            pagesize=A4,
            rightMargin=18 * mm,
            leftMargin=18 * mm,
            topMargin=18 * mm,
            bottomMargin=18 * mm,
            title=(
                f"ClinicBot Clinical Summary - Session {session_id}"
            ),
            author="ClinicBot",
        )

        styles = getSampleStyleSheet()

        styles.add(
            ParagraphStyle(
                name="ClinicTitle",
                parent=styles["Title"],
                fontSize=21,
                textColor=colors.HexColor("#087E8B"),
                alignment=TA_CENTER,
                spaceAfter=6,
            )
        )

        styles.add(
            ParagraphStyle(
                name="SectionHeading",
                parent=styles["Heading2"],
                fontSize=12,
                textColor=colors.HexColor("#087E8B"),
                spaceBefore=12,
                spaceAfter=6,
            )
        )

        styles.add(
            ParagraphStyle(
                name="ReportBody",
                parent=styles["BodyText"],
                fontSize=9,
                leading=14,
                spaceAfter=5,
            )
        )

        # Safely escape database text before adding PDF markup.
        def safe_text(value):
            if value is None or str(value).strip() == "":
                return "Not provided"

            return escape(
                str(value)
            ).replace("\n", "<br/>")

        # Recognize common negative responses.
        def is_negative_response(value):
            if value is None:
                return True

            normalized = str(value).strip().lower()

            return normalized in {
                "",
                "no",
                "none",
                "nil",
                "n/a",
                "na",
                "not applicable",
                "not provided",
                "no history",
                "no medical history",
            }

        def add_section(story, heading, content):
            story.append(
                Paragraph(
                    heading,
                    styles["SectionHeading"],
                )
            )

            for item in content:
                story.append(
                    Paragraph(
                        item,
                        styles["ReportBody"],
                    )
                )

        story = []

        # --------------------------------------------------
        # REPORT HEADER
        # --------------------------------------------------

        story.append(
            Paragraph(
                "ClinicBot",
                styles["ClinicTitle"],
            )
        )

        story.append(
            Paragraph(
                "Clinical Summary Report",
                styles["Heading2"],
            )
        )

        story.append(Spacer(1, 8))

        story.append(
            Paragraph(
                "<b>Report status:</b> APPROVED",
                styles["ReportBody"],
            )
        )

        story.append(
            Paragraph(
                f"<b>Intake Session ID:</b> {session_id}",
                styles["ReportBody"],
            )
        )

        story.append(
            Paragraph(
                f"<b>Report date:</b> "
                f"{datetime.now().strftime('%d %B %Y')}",
                styles["ReportBody"],
            )
        )

        story.append(Spacer(1, 10))

        # --------------------------------------------------
        # 1. PATIENT INFORMATION
        # --------------------------------------------------

        add_section(
            story,
            "1. Patient Information",
            [
                f"<b>Patient name:</b> "
                f"{safe_text(patient_user.full_name)}",

                f"<b>Email:</b> "
                f"{safe_text(patient_user.email)}",

                f"<b>Age:</b> "
                f"{safe_text(patient.age)}",

                f"<b>Gender:</b> "
                f"{safe_text(patient.gender)}",

                f"<b>Phone:</b> "
                f"{safe_text(patient.phone)}",
            ],
        )

        # --------------------------------------------------
        # 2. PATIENT INTAKE INFORMATION
        # --------------------------------------------------

        add_section(
            story,
            "2. Patient Intake Information",
            [
                f"<b>Chief complaint:</b> "
                f"{safe_text(session.chief_complaint)}",

                f"<b>Duration:</b> "
                f"{safe_text(session.symptom_duration)}",

                f"<b>Previous experience:</b> "
                f"{safe_text(session.previous_experience)}",
            ],
        )

        # --------------------------------------------------
        # 3. REPORTED SYMPTOMS
        # --------------------------------------------------

        symptom_content = []

        if symptoms:
            for item in symptoms:
                symptom_content.append(
                    f"- <b>{safe_text(item.symptom_name)}</b>"
                    f" | Severity: {safe_text(item.severity)}"
                    f" | Duration: {safe_text(item.duration)}"
                )
        else:
            symptom_content.append(
                "No symptoms recorded."
            )

        add_section(
            story,
            "3. Reported Symptoms",
            symptom_content,
        )

        # --------------------------------------------------
        # 4. MEDICAL HISTORY
        # --------------------------------------------------

        reported_history = [
            item
            for item in medical_history
            if not is_negative_response(
                item.condition_name
            )
        ]

        history_content = []

        if reported_history:
            for item in reported_history:
                history_content.append(
                    f"- <b>{safe_text(item.condition_name)}</b>"
                    f" | Type: {safe_text(item.history_type)}"
                    f" | Details: {safe_text(item.details)}"
                )
        else:
            history_content.append(
                "No medical history reported."
            )

        add_section(
            story,
            "4. Medical History",
            history_content,
        )

        # --------------------------------------------------
        # 5. CURRENT MEDICATIONS
        # --------------------------------------------------

        reported_medications = [
            item
            for item in medications
            if not is_negative_response(
                item.medication_name
            )
        ]

        medication_content = []

        if reported_medications:
            for item in reported_medications:
                medication_content.append(
                    f"- <b>{safe_text(item.medication_name)}</b>"
                    f" | Dosage: {safe_text(item.dosage)}"
                    f" | Frequency: {safe_text(item.frequency)}"
                )
        else:
            medication_content.append(
                "No medications reported."
            )

        add_section(
            story,
            "5. Current Medications",
            medication_content,
        )

        # --------------------------------------------------
        # 6. ALLERGIES
        # --------------------------------------------------

        reported_allergies = [
            item
            for item in allergies
            if not is_negative_response(
                item.allergen
            )
        ]

        allergy_content = []

        if reported_allergies:
            for item in reported_allergies:
                allergy_content.append(
                    f"- <b>{safe_text(item.allergen)}</b>"
                    f" | Reaction: {safe_text(item.reaction)}"
                )
        else:
            allergy_content.append(
                "No allergies reported."
            )

        add_section(
            story,
            "6. Allergies",
            allergy_content,
        )

        # --------------------------------------------------
        # 7. CLINICAL SUMMARY (SOAP)
        # --------------------------------------------------

        summary_text = clinical_summary.summary or ""

        summary_text = summary_text.replace(
            "AI-GENERATED DRAFT - REQUIRES DOCTOR REVIEW",
            "AI-GENERATED SUMMARY - REVIEWED AND APPROVED BY DOCTOR",
        )

        add_section(
            story,
            "7. Clinical Summary (SOAP)",
            [
                safe_text(summary_text),
            ],
        )

        # --------------------------------------------------
        # 8. DOCTOR REVIEW
        # --------------------------------------------------

        review_status_text = (
            clinical_summary.review_status or "approved"
        ).replace("_", " ").title()

        add_section(
            story,
            "8. Doctor Review",
            [
                f"<b>Reviewing doctor:</b> "
                f"{safe_text(current_user.full_name)}",

                f"<b>Review status:</b> "
                f"{safe_text(review_status_text)}",

                f"<b>Doctor notes:</b> "
                f"{safe_text(clinical_summary.doctor_notes)}",
            ],
        )

        # --------------------------------------------------
        # CLINICAL DISCLAIMER
        # --------------------------------------------------

        story.append(Spacer(1, 15))

        story.append(
            Paragraph(
                "<b>Clinical Disclaimer</b><br/>"
                "This document contains patient-reported information "
                "and a clinical summary reviewed by a doctor. "
                "It is intended to support clinical documentation. "
                "It is not a substitute for professional medical "
                "judgment or independent clinical assessment.",
                styles["Italic"],
            )
        )

        # --------------------------------------------------
        # GENERATE AND RETURN PDF
        # --------------------------------------------------

        document.build(story)

        pdf_buffer.seek(0)

        filename = (
            f"ClinicBot_Session_{session_id}.pdf"
        )

        log_event("summary.export_pdf", user=current_user, request=request, target_type="session", target_id=session_id)
        return Response(
            content=pdf_buffer.getvalue(),
            media_type="application/pdf",
            headers={
                "Content-Disposition": (
                    f'attachment; filename="{filename}"'
                ),
                "Cache-Control": "no-store",
            },
        )

    except HTTPException:
        raise

    except SQLAlchemyError as exc:
        logger.exception(
            "Database error generating clinical summary PDF."
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "Unable to generate clinical summary PDF."
            ),
        ) from exc

    except Exception as exc:
        logger.exception(
            "Unexpected error generating clinical summary PDF."
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "Unable to generate clinical summary PDF."
            ),
        ) from exc