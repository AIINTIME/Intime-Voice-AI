"""Settings > Personalization > Retention: may the Super Admin application restore this company's purged tools and knowledge bases?

  GET /api/settings/retention   the company's choice. Anyone with View on Personalization (the card is read-only for them).
  PUT /api/settings/retention   change it. Admin only: it decides for the whole company, and unchecking deletes data for good.

One value per company. The company comes from the login, never from the request. Rules and the Super Admin's restore rule:
app/services/retention.py."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import RETENTION_CONSENT_VERSION
from app.schemas.retention import RetentionIn, RetentionOut
from app.services import retention
from app.services.tenancy import Context, get_context, require_admin_page, require_page

logger = logging.getLogger("retention_router")

PAGE = "settings.personalization"
router = APIRouter(prefix="/api/settings/retention", tags=["retention"], dependencies=[Depends(require_page(PAGE))])


def _granted(proof: dict | None, on: bool, key: str) -> str | None:
    return proof.get(key) if on and isinstance(proof, dict) and proof.get("state") == "granted" else None


def _out(current: retention.Retention, ctx: Context) -> RetentionOut:
    can_change = ctx.is_admin and ctx.allows(PAGE, "edit")
    tools_on, kb_on = current.on(retention.KIND_TOOLS), current.on(retention.KIND_KB)
    return RetentionOut(
        available=True,
        tools_consent=tools_on,
        kb_consent=kb_on,
        tools_consent_updated_at=current.tools_updated_at,
        kb_consent_updated_at=current.kb_updated_at,
        can_change=can_change,
        tools_consent_by=_granted(current.tools_proof, tools_on, "email") if can_change else None,
        tools_consent_version=_granted(current.tools_proof, tools_on, "version") if can_change else None,
        kb_consent_by=_granted(current.kb_proof, kb_on, "email") if can_change else None,
        kb_consent_version=_granted(current.kb_proof, kb_on, "version") if can_change else None,
    )


@router.get("", response_model=RetentionOut)
def get_retention(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    try:
        return _out(retention.get_retention(db, ctx.tenant_id), ctx)
    except retention.RetentionStorageMissing:
        return RetentionOut(available=False)


@router.put("", response_model=RetentionOut, dependencies=[Depends(require_admin_page(PAGE))])
def put_retention(payload: RetentionIn, request: Request, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    consent = None
    if payload.consent is not None:
        consent = retention.ConsentEvidence(
            organisation_name=payload.consent.organisation_name,
            designation=payload.consent.designation,
            agree=payload.consent.agree,
            version=payload.consent.version,
            ip=request.client.host if request.client else None,  # from the request, never from the body
            user_agent=(request.headers.get("user-agent") or "")[:300] or None,
        )
    try:
        result = retention.set_retention(db, ctx.user, ctx.tenant_id, payload.tools_consent, payload.kb_consent, payload.confirm_delete, consent=consent)
    except retention.RetentionConsentRequired as exc:
        raise HTTPException(
            status_code=409,
            detail={"code": "retention_consent_required", "message": exc.reason, "kinds": exc.kinds, "version": RETENTION_CONSENT_VERSION},
        ) from exc
    except retention.RetentionConfirmRequired as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "retention_confirm_required",
                "message": "Unchecking deletes the purged items for good. Confirm to continue.",
                "toolsToDelete": exc.tools_to_delete,
                "kbToDelete": exc.kb_to_delete,
            },
        ) from exc
    except retention.RetentionDeleteFailed as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except retention.RetentionStorageMissing as exc:
        raise HTTPException(status_code=503, detail="Retention is not available yet: the database update has not been applied.") from exc
    except retention.RetentionNoAgreementRecord as exc:
        raise HTTPException(status_code=409, detail="No agreement record was found for the company's Admins. Accept the agreement first.") from exc
    return _out(result.retention, ctx)
