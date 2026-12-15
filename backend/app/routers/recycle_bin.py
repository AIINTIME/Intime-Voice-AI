"""Settings > Recycle Bin: does deleting an agent, a telephony number, a tool, a knowledge base or a contact go to the
company's own recycle bin at all, or happen for good right away? Shares its page key with the Data Compliance tab (the
natural home for retention/deletion policy, and the tab already reads DPDP settings) rather than a new catalogue entry.

  GET /api/settings/recycle-bin   the company's choice, one kind at a time. Anyone with View on Data Compliance.
  PUT /api/settings/recycle-bin   change it. Admin only: it decides for the whole company. Not retroactive — see
                                  app/services/recycle_bin.py."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.recycle_bin import RecycleBinSettingsIn, RecycleBinSettingsOut
from app.services import recycle_bin, retention
from app.services.tenancy import Context, get_context, require_admin_page, require_page

PAGE = "settings.data_compliance"
router = APIRouter(prefix="/api/settings/recycle-bin", tags=["recycle_bin"], dependencies=[Depends(require_page(PAGE))])


def _out(choice: recycle_bin.RecycleBinChoice, ctx: Context) -> RecycleBinSettingsOut:
    kind_out = {
        kind: {"enabled": choice.on(kind), "updated_at": choice.when(kind)}
        for kind in recycle_bin.KINDS
    }
    return RecycleBinSettingsOut(
        available=True,
        can_change=ctx.is_admin and ctx.allows(PAGE, "edit"),
        agent=kind_out[recycle_bin.KIND_AGENT],
        telephony=kind_out[recycle_bin.KIND_TELEPHONY],
        tools=kind_out[recycle_bin.KIND_TOOLS],
        kb=kind_out[recycle_bin.KIND_KB],
        contact=kind_out[recycle_bin.KIND_CONTACT],
    )


@router.get("", response_model=RecycleBinSettingsOut)
def get_recycle_bin_settings(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    try:
        return _out(recycle_bin.get_settings(db, ctx.tenant_id), ctx)
    except recycle_bin.RecycleBinStorageMissing:
        return RecycleBinSettingsOut(available=False)


@router.put("", response_model=RecycleBinSettingsOut, dependencies=[Depends(require_admin_page(PAGE))])
async def put_recycle_bin_settings(payload: RecycleBinSettingsIn, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Turning a kind off purges everything currently in its recycle bin, for good (app/services/recycle_bin.py).
    Refused with a 409 (`recycle_bin_confirm_required`, one count per kind) unless `payload.confirm` is set, once
    the screen has shown the Admin what would be deleted."""
    wanted = {
        recycle_bin.KIND_AGENT: payload.agent,
        recycle_bin.KIND_TELEPHONY: payload.telephony,
        recycle_bin.KIND_TOOLS: payload.tools,
        recycle_bin.KIND_KB: payload.kb,
        recycle_bin.KIND_CONTACT: payload.contact,
    }
    try:
        result, _purged = await recycle_bin.set_all(db, ctx.user, ctx.tenant_id, wanted, confirm=payload.confirm)
    except recycle_bin.RecycleBinConfirmRequired as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "recycle_bin_confirm_required",
                "message": "Turning this off deletes everything already in its recycle bin, for good. Confirm to continue.",
                "toDelete": exc.counts,
            },
        ) from exc
    except retention.RetentionDeleteFailed as exc:
        db.rollback()
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except recycle_bin.RecycleBinStorageMissing as exc:
        raise HTTPException(status_code=503, detail="Recycle Bin settings are not available yet: the database update has not been applied.") from exc
    return _out(result, ctx)
