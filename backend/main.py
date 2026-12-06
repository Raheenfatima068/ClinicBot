
import logging
import os

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from database import Base, engine
from models import User
from routers.auth import router as auth_router
from routers.patient import router as patient_router
from routers.intake import router as intake_router
from routers.symptoms import router as symptoms_router
from routers.medical_history import router as medical_history_router
from routers.medications import router as medications_router
from routers.allergies import router as allergies_router
from routers.conversation import router as conversation_router
from routers.ai import router as ai_router
from routers.doctor import router as doctor_router
from routers.admin import router as admin_router
from routers.consent import router as consent_router
from routers.family_history import router as family_history_router
from routers.medical_documents import router as medical_documents_router
from routers.qr import router as qr_router
from routers import prescriptions
from routers import verify
from routers import patient_history
from routers import pharmacy
from routers import medicine_suggestions

# Configure application logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("clinicbot")

app = FastAPI(
    title="ClinicBot API",
    description="Pre-Consultation Patient Intake & Symptom Summary Portal",
    version="1.0.0"
)


# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Security headers on every response
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if os.getenv("ENVIRONMENT", "development").strip().lower() == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

# Global handler for unexpected server errors
@app.exception_handler(Exception)
async def unexpected_exception_handler(
    request: Request,
    exc: Exception
):
    logger.exception(
        "Unexpected error while processing %s %s",
        request.method,
        request.url.path,
        exc_info=exc,
    )

    return JSONResponse(
        status_code=500,
        content={
            "detail": "An unexpected server error occurred. Please try again later."
        },
    )


# Create database tables
Base.metadata.create_all(bind=engine)


# Register API routers
app.include_router(auth_router)
app.include_router(patient_router)
app.include_router(intake_router)
app.include_router(qr_router)
app.include_router(symptoms_router)
app.include_router(medical_history_router)
app.include_router(medications_router)
app.include_router(allergies_router)
app.include_router(conversation_router)
app.include_router(ai_router)
app.include_router(doctor_router)
app.include_router(admin_router)
app.include_router(consent_router)
app.include_router(family_history_router)
app.include_router(medical_documents_router)
app.include_router(prescriptions.router)
app.include_router(verify.router)
app.include_router(patient_history.router)
app.include_router(pharmacy.router)
from routers.audit_log import router as audit_log_router
app.include_router(medicine_suggestions.router)
app.include_router(audit_log_router)

@app.get("/")
def root():
    return {
        "message": "ClinicBot API is running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }
