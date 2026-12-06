from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from database import get_db
from dependencies import get_current_admin_user
from models import AuditLog, User

router = APIRouter(prefix="/admin/audit-logs", tags=["Audit log"])


@router.get("")
def list_audit_logs(
    action: str | None = Query(default=None, max_length=50),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    query = db.query(AuditLog).filter(
        or_(
            AuditLog.tenant_id == current_admin.tenant_id,
            AuditLog.tenant_id.is_(None),
        )
    )
    if action:
        query = query.filter(AuditLog.action == action)

    total = query.count()
    rows = query.order_by(AuditLog.id.desc()).offset(offset).limit(limit).all()

    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "id": r.id,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "user_id": r.user_id,
                "role": r.role,
                "action": r.action,
                "target_type": r.target_type,
                "target_id": r.target_id,
                "outcome": r.outcome,
                "ip_address": r.ip_address,
            }
            for r in rows
        ],
    }