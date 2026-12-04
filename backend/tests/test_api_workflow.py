from database import SessionLocal
from models import ClinicalSummary

def test_patient_intake_workflow(
    api_client,
    test_clinic,
    test_doctor,
):

    # 1. Register patient
    registration = api_client.post(
        "/auth/register",
        json={
            "full_name": "Workflow Patient",
            "email": "workflow.patient@clinicbot.com",
            "password": "PatientTest@123",
        },
    )

    assert registration.status_code == 200

    # 2. Login patient
    login = api_client.post(
        "/auth/login",
        json={
            "email": "workflow.patient@clinicbot.com",
            "password": "PatientTest@123",
        },
    )

    assert login.status_code == 200

    patient_token = login.json()["access_token"]

    patient_headers = {
        "Authorization": f"Bearer {patient_token}"
    }

    # 3. Create intake session
    intake = api_client.post(
        "/intake/sessions",
        params={
            "chief_complaint": "Severe headache",
            "symptom_duration": "2 days",
        },
        headers=patient_headers,
    )

    assert intake.status_code == 200

    intake_data = intake.json()

    assert intake_data["chief_complaint"] == "Severe headache"
    assert intake_data["symptom_duration"] == "2 days"
    assert intake_data["status"] == "active"
    assert intake_data["assigned_doctor_id"] == test_doctor

    # 4. Retrieve patient's intake history
    history = api_client.get(
        "/intake/sessions",
        headers=patient_headers,
    )

    assert history.status_code == 200
    assert len(history.json()) == 1

    assert history.json()[0]["chief_complaint"] == "Severe headache"

    # 5. Verify doctor can log in
    doctor_login = api_client.post(
        "/auth/login",
        json={
            "email": "doctor.test@clinicbot.com",
            "password": "DoctorTest@123",
        },
    )

    assert doctor_login.status_code == 200
    assert doctor_login.json()["token_type"] == "bearer"

def test_editing_intake_answer_clears_structured_summary(
    api_client,
    test_clinic,
    test_doctor,
):
    # 1. Register patient
    registration = api_client.post(
        "/auth/register",
        json={
            "full_name": "Summary Edit Patient",
            "email": "summary.edit@clinicbot.com",
            "password": "PatientTest@123",
        },
    )

    assert registration.status_code == 200

    # 2. Login patient
    login = api_client.post(
        "/auth/login",
        json={
            "email": "summary.edit@clinicbot.com",
            "password": "PatientTest@123",
        },
    )

    assert login.status_code == 200

    patient_token = login.json()["access_token"]

    patient_headers = {
        "Authorization": f"Bearer {patient_token}"
    }

    # 3. Create intake session
    intake = api_client.post(
        "/intake/sessions",
        params={
            "chief_complaint": "Severe headache",
            "symptom_duration": "2 days",
        },
        headers=patient_headers,
    )

    assert intake.status_code == 200

    session_id = intake.json()["id"]

    # 4. Create an existing structured clinical summary
    structured_data = {
        "overall_severity": "moderate",
        "red_flags": [],
        "findings": [
            {
                "point": "Patient reports headache",
                "severity": "moderate",
                "red_flag": False,
                "evidence": "Headache for two days",
                "source_question": "chief_complaint",
            }
        ],
        "soap": {
            "subjective": "Patient reports headache.",
            "objective": "No objective examination findings provided.",
            "assessment": "Headache reported by patient.",
            "plan": "Requires doctor review.",
        },
    }

    db = SessionLocal()

    try:
        summary = ClinicalSummary(
            intake_session_id=session_id,
            summary="Previously generated clinical summary",
            structured_data=structured_data,
            generation_status="completed",
            review_status="reviewed",
            doctor_notes="Previous doctor notes",
        )

        db.add(summary)
        db.commit()
        db.refresh(summary)

        summary_id = summary.id

    finally:
        db.close()

    # 5. Edit the existing chief complaint
    edit_response = api_client.post(
        f"/conversation/sessions/{session_id}/answer",
        params={
            "answer": "Severe headache with dizziness",
            "field": "chief_complaint",
        },
        headers=patient_headers,
    )

    assert edit_response.status_code == 200

    edit_data = edit_response.json()

    assert edit_data["updated"] is True
    assert edit_data["field"] == "chief_complaint"
    assert edit_data["answer"] == "Severe headache with dizziness"

    # 6. Verify database changes
    db = SessionLocal()

    try:
        updated_summary = (
            db.query(ClinicalSummary)
            .filter(ClinicalSummary.id == summary_id)
            .first()
        )

        assert updated_summary is not None

        # Old structured JSON must be removed.
        assert updated_summary.structured_data is None

        # Old summary must be invalidated.
        assert "intake answers have changed" in updated_summary.summary

        assert updated_summary.generation_status == "failed"
        assert updated_summary.review_status == "pending"
        assert updated_summary.doctor_notes is None

    finally:
        db.close()
