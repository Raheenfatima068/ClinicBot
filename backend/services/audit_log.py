"""Audit log helper: records who did what and when.

Stores ids and action names only, never medical content.
A failure here must never break the real request.
"""
import logging

from database import SessionLocal
from models import AuditLog

logger = logging.getLogger(__name__)


def _client_ip(request):
    if request is None or request.client is None:
        return None
    return request.client.host


def log_event(action, user=None, request=None, target_type=None,
              target_id=None, outcome="success"):
    try:
        db = SessionLocal()
        try:
            db.add(AuditLog(
                user_id=getattr(user, "id", None),
                role=getattr(user, "role", None),
                tenant_id=getattr(user, "tenant_id", None),
                action=action,
                target_type=target_type,
                target_id=target_id,
                outcome=outcome,
                ip_address=_client_ip(request),
            ))
            db.commit()
        finally:
            db.close()
    except Exception:
        logger.warning("Audit log write failed for action %s", action, exc_info=True)